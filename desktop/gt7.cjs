// Gran Turismo 7 (PS4/PS5): la consola manda por UDP (puerto 33740) un paquete de 296 bytes cifrado con Salsa20 a quien le «salude» con una «A»
// al puerto 33739 de la consola, cada pocos segundos. Aquí se descifra y se convierte al mismo formato de eventos que el lector (readers/*.cs).
// Formato del paquete según la comunidad (no es oficial); sin verificar con una consola real.
const dgram = require('node:dgram')

const GAME = 'Gran Turismo 7'
const KEY = Buffer.from('Simulator Interface Packet GT7 ver 0.0').subarray(0, 32)
const MAGIC = 0x47375330
const HEARTBEAT_MS = 8000
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/

const rotl = (v, n) => ((v << n) | (v >>> (32 - n))) >>> 0

/** Salsa20/20 con clave de 32 bytes y nonce de 8 bytes (contador desde 0). Cifrar y descifrar son la misma operación. */
function salsa20(key, nonce, data) {
  const k = (i) => key.readUInt32LE(i * 4)
  const s = [0x61707865, k(0), k(1), k(2), k(3), 0x3320646e, nonce.readUInt32LE(0), nonce.readUInt32LE(4), 0, 0, 0x79622d32, k(4), k(5), k(6), k(7), 0x6b206574]
  const out = Buffer.alloc(data.length)
  for (let off = 0; off < data.length; off += 64) {
    const x = s.slice()
    const q = (a, b, c, d) => {
      x[b] = (x[b] ^ rotl((x[a] + x[d]) >>> 0, 7)) >>> 0
      x[c] = (x[c] ^ rotl((x[b] + x[a]) >>> 0, 9)) >>> 0
      x[d] = (x[d] ^ rotl((x[c] + x[b]) >>> 0, 13)) >>> 0
      x[a] = (x[a] ^ rotl((x[d] + x[c]) >>> 0, 18)) >>> 0
    }
    for (let i = 0; i < 10; i++) {
      q(0, 4, 8, 12); q(5, 9, 13, 1); q(10, 14, 2, 6); q(15, 3, 7, 11)
      q(0, 1, 2, 3); q(5, 6, 7, 4); q(10, 11, 8, 9); q(15, 12, 13, 14)
    }
    for (let i = 0; i < 64 && off + i < data.length; i++) {
      const word = (x[i >> 2] + s[i >> 2]) >>> 0
      out[off + i] = data[off + i] ^ ((word >>> ((i & 3) * 8)) & 0xff)
    }
    s[8] = (s[8] + 1) >>> 0
    if (s[8] === 0) s[9] = (s[9] + 1) >>> 0
  }
  return out
}

/** Descifra un paquete de GT7; devuelve undefined si no lo es. */
function decrypt(msg) {
  if (msg.length < 296) return undefined
  const iv1 = msg.readUInt32LE(0x40)
  const nonce = Buffer.alloc(8)
  nonce.writeUInt32LE((iv1 ^ 0xdeadbeaf) >>> 0, 0)
  nonce.writeUInt32LE(iv1, 4)
  const p = salsa20(KEY, nonce, msg.subarray(0, 296))
  return p.readUInt32LE(0) === MAGIC ? p : undefined
}

/** Campos que usa RaceLife de un paquete ya descifrado. */
function parse(p) {
  const mps = p.readFloatLE(0x4c)
  return {
    x: p.readFloatLE(0x04), z: p.readFloatLE(0x0c), mps, kmh: mps * 3.6,
    rpm: p.readFloatLE(0x3c), fuel: p.readFloatLE(0x44),
    id: p.readInt32LE(0x70), // número de paquete: la consola manda 60 por segundo
    lap: p.readInt16LE(0x74), lastLapMs: p.readInt32LE(0x7c),
    running: (p[0x8e] & 0x03) === 0x01, // bit 0: en pista; bit 1: en pausa
    gear: p[0x90] & 0x0f, gas: p[0x91] / 255, brake: p[0x92] / 255,
    carCode: p.readInt32LE(0x124),
  }
}

/** Convierte paquetes consecutivos en eventos: muestras continuas y un aviso al completar cada vuelta. */
function createConverter(emit) {
  let dist = 0, ts = 0, lastId, lastLap
  return (p) => {
    const f = parse(p)
    // el reloj y la distancia salen del número de paquete, no de la hora de llegada: la red no los deforma
    let steps = lastId === undefined ? 0 : f.id - lastId
    if (lastId !== undefined && steps <= 0 && steps > -60) return // repetido o llegado fuera de orden
    if (steps < 0 || steps > 600) steps = 0 // la consola empezó a contar de nuevo
    lastId = f.id
    if (f.running) {
      ts += (steps * 1000) / 60
      dist += (f.mps * steps) / 60
      emit({ type: 'sample', game: GAME, dist, x: f.x, z: f.z, kmh: f.kmh, ts, gas: f.gas, brake: f.brake, gear: f.gear, rpm: f.rpm, fuel: f.fuel })
    }
    if (lastLap !== undefined && f.lap > lastLap && f.lastLapMs > 0) {
      emit({ type: 'lap', game: GAME, lap: f.lap - 1, ms: f.lastLapMs, car: `gt7 Coche ${f.carCode}`, track: GAME })
    }
    if (f.lap >= 0) lastLap = f.lap
  }
}

/** Escucha GT7 en la consola cuya IP se indique con setIp (vacía = apagado). Devuelve { setIp, stop }. */
function startGt7(emit) {
  const socket = dgram.createSocket('udp4')
  let ip = ''
  const convert = createConverter(emit)
  let lastPacket = 0
  const beat = () => { if (ip) socket.send('A', 33739, ip, () => {}) }
  socket.on('error', () => {}) // puerto ocupado o red caída: se reintenta con el siguiente saludo
  socket.on('message', (msg) => {
    const p = decrypt(msg)
    if (!p) return
    lastPacket = Date.now()
    convert(p)
  })
  socket.bind(33740)
  const timer = setInterval(beat, HEARTBEAT_MS)
  // sin paquetes durante unos segundos (juego cerrado o en menús): se limpia el panel en directo
  const idle = setInterval(() => {
    if (lastPacket && Date.now() - lastPacket > 4000) {
      lastPacket = 0
      emit({ type: 'status', game: null })
    }
  }, 2000)
  return {
    setIp(v) {
      ip = IPV4.test(String(v).trim()) ? String(v).trim() : ''
      beat()
    },
    stop() {
      clearInterval(timer)
      clearInterval(idle)
      try { socket.close() } catch { /* ya cerrado */ }
    },
  }
}

module.exports = { startGt7, salsa20, decrypt, parse, createConverter, GAME }
