// Conexión con los simuladores. Aquí solo se mueven datos; la página (app/src/telemetry) los interpreta y guarda las vueltas.
//  - Assetto Corsa: UDP 9996 (saludo + aviso por vuelta).
//  - Richard Burns Rally (plugin NGP): UDP 6777; aquí se le añaden los nombres de coche y tramo (rbr.cjs).
//  - BeamNG.drive: UDP 4444 (OutGauge) y 4445 (OutSim).
//  - Los demás (ACC, AC Rally, AC EVO, iRacing, rFactor 2, LMU, RaceRoom, Automobilista 2, ETS2 y ATS) dejan sus datos en memoria
//    compartida de Windows: los lee un programa pequeño (readers/*.cs), que escribe una línea JSON por evento.
const dgram = require('node:dgram')
const { spawn } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs')
const { createRbrNames } = require('./rbr.cjs')

const LOCAL = '127.0.0.1'
const AC_PORT = 9996
// El 6776 de NGP se lo quedan MOZA Pit House y SimHub: RaceLife usa el suyo y NGP manda a los dos (udpTelemetryEndpoints).
const RBR_PORT = 6777
const RETRY_MS = 4000 // mientras AC no conteste se vuelve a llamar: así se conecta solo cuando abres el juego
const READER = path.join(__dirname, 'bin', 'racelife-lector.exe')
const FRESH_MS = 5000
const STABLE_MS = 60_000

const close = (socket) => { try { socket.close() } catch { /* ya cerrado */ } }

// Una fuente se arranca con `fail`, que apunta por qué no puede recibir, y devuelve { stop, busy? } (busy: está mandando datos ahora mismo).

/** Escucha en puertos UDP de este PC. */
const udp = (ports, onMessage) => (fail) => {
  const sockets = ports.map(([port, tag]) => {
    const s = dgram.createSocket({ type: 'udp4', reuseAddr: true })
    s.on('error', () => fail('port'))
    s.on('message', (msg) => onMessage(msg, tag))
    s.bind(port, LOCAL)
    return s
  })
  return { stop: () => sockets.forEach(close) }
}

/** Assetto Corsa no manda nada hasta que se le saluda. */
const assettoCorsa = (send) => (fail) => {
  const request = (op) => {
    const b = Buffer.alloc(12)
    b.writeInt32LE(1, 0)
    b.writeInt32LE(1, 4)
    b.writeInt32LE(op, 8)
    return b
  }
  const socket = dgram.createSocket('udp4')
  let timer
  socket.on('error', () => fail('port'))
  socket.on('message', (msg) => {
    send('telemetry:packet', new Uint8Array(msg))
    if (msg.length === 408) socket.send(request(2), AC_PORT, LOCAL) // tras el saludo, pedir un aviso por vuelta
  })
  socket.bind(0, () => {
    const hello = () => socket.send(request(0), AC_PORT, LOCAL, () => {})
    hello()
    timer = setInterval(hello, RETRY_MS)
  })
  return { stop: () => { clearInterval(timer); close(socket) } }
}

/** El lector de memoria compartida. Si se cae, se vuelve a abrir (cada vez más tarde si se sigue cayendo). */
const reader = (send, exe) => (fail) => {
  let proc, timer, stopped = false, delay = 1000, heard = 0
  const start = () => {
    if (!fs.existsSync(exe)) return fail('reader')
    const born = Date.now()
    let buf = ''
    let gone = false
    proc = spawn(exe, [], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }) // por su entrada sabe que la app sigue abierta
    proc.stdin.on('error', () => undefined)
    proc.stdout.setEncoding('utf8') // une las letras de varios bytes aunque lleguen partidas entre dos trozos
    proc.stdout.on('data', (d) => {
      const lines = (buf + d).split('\n')
      buf = lines.pop() ?? ''
      for (const l of lines) {
        let event
        try { event = JSON.parse(l) } catch { continue } // línea a medias
        if (event.type !== 'status' && event.type !== 'truckStatus') heard = Date.now()
        send('telemetry:event', event)
      }
    })
    const ended = () => {
      if (stopped || gone) return
      gone = true
      fail('reader')
      send('telemetry:event', { type: 'status', game: null })
      delay = Date.now() - born > STABLE_MS ? 1000 : Math.min(delay * 2, 30_000)
      timer = setTimeout(() => { fail(undefined); start() }, delay)
    }
    proc.on('error', ended)
    proc.on('exit', ended)
  }
  start()
  return { busy: () => Date.now() - heard < FRESH_MS, stop: () => { stopped = true; clearTimeout(timer); proc?.kill() } }
}

const READER_IDS = ['shm', 'iracing', 'rf2', 'r3e', 'ams2', 'truck'] // los nombres que usa la página para los juegos del lector
const simhub = () => fs.existsSync(path.join(process.env['ProgramFiles(x86)'] || 'C:/Program Files (x86)', 'SimHub', 'ETS2Reader.dll'))

/**
 * Arranca la escucha; `send(channel, data)` entrega a la página lo que llega. Devuelve { stop, restart }.
 * `restart(ids)` vuelve a conectar esas fuentes y, pasado un momento, dice cuál no ha podido ({} = todas bien).
 */
function startTelemetry(send, rbrRoot = () => undefined, { exe = READER } = {}) {
  const rbrNames = createRbrNames(rbrRoot)
  const packet = (msg, tag, extra) => send('telemetry:udp', { tag, ts: performance.now(), bytes: new Uint8Array(msg), ...extra }) // la hora se anota al llegar: en la página puede haber retraso
  const all = {
    ac: assettoCorsa(send),
    beamng: udp([[4444, 'gauge'], [4445, 'sim']], (msg, tag) => packet(msg, tag)),
    rbr: udp([[RBR_PORT, 'rbr']], (msg, tag) => { if (msg.length === 664) packet(msg, tag, rbrNames(msg)) }),
    reader: reader(send, exe),
  }
  const running = {}
  const start = (id) => {
    const run = running[id] = { problem: undefined, stop: () => {} }
    Object.assign(run, all[id]((problem) => { run.problem = problem }))
  }
  Object.keys(all).forEach(start)

  const sourceOf = (id) => (READER_IDS.includes(id) ? 'reader' : Object.hasOwn(all, id) && id !== 'reader' ? id : undefined)
  return {
    stop: () => Object.values(running).forEach((r) => r.stop()),
    async restart(ids, waitMs = 1500) {
      const known = ids.filter(sourceOf)
      // si el lector está mandando datos de otro juego no se reinicia: se cortaría su grabación
      const again = [...new Set(known.map(sourceOf))].filter((s) => !running[s].busy?.())
      again.forEach((s) => running[s].stop())
      await new Promise((r) => setTimeout(r, 300)) // los puertos tardan un momento en quedar libres
      again.forEach(start)
      await new Promise((r) => setTimeout(r, waitMs))
      const problem = (id) => running[sourceOf(id)].problem ?? (id === 'truck' && !simhub() ? 'reader' : undefined)
      return Object.fromEntries(known.filter(problem).map((id) => [id, problem(id)]))
    },
  }
}

module.exports = { startTelemetry }
