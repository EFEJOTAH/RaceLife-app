// Conexión con los simuladores. Aquí solo se mueven datos; la página (app/src/telemetry) los interpreta y guarda las vueltas.
//  - Assetto Corsa: UDP 9996 (saludo + aviso por vuelta).
//  - Richard Burns Rally (plugin NGP): UDP 6777; aquí se le añaden los nombres de coche y tramo (rbr.cjs).
//  - ACC y AC Rally: memoria compartida de Windows, leída por shm.ps1 (PowerShell), que escribe una línea JSON por evento.
const dgram = require('node:dgram')
const { spawn } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs')
const { createRbrNames } = require('./rbr.cjs')

const AC_PORT = 9996
// El 6776 de NGP se lo quedan MOZA Pit House y SimHub: RaceLife usa el suyo y NGP manda a los dos (udpTelemetryEndpoints).
const RBR_PORT = 6777
const RETRY_MS = 4000 // mientras AC no conteste se vuelve a llamar: así se conecta solo cuando abres el juego

function request(op) {
  const b = Buffer.alloc(12)
  b.writeInt32LE(1, 0)
  b.writeInt32LE(1, 4)
  b.writeInt32LE(op, 8)
  return b
}

/** Una fuente de datos: se arranca y devuelve cómo pararla. `fail` apunta por qué no puede recibir. */
function sources(send, rbrRoot) {
  const udp = (ports, onMessage) => (fail) => {
    const sockets = ports.map(([port, tag]) => {
      const s = dgram.createSocket({ type: 'udp4', reuseAddr: true })
      s.on('error', () => fail('port'))
      s.on('message', (msg) => onMessage(msg, tag))
      s.bind(port, '127.0.0.1')
      return s
    })
    return () => { for (const s of sockets) { try { s.close() } catch { /* ya cerrado */ } } }
  }
  // Un lector de PowerShell por familia de juegos: escribe líneas JSON y espera a que su juego abra su memoria
  const reader = (file) => (fail) => {
    if (!fs.existsSync(path.join(__dirname, file))) { fail('reader'); return () => {} }
    const proc = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, file)], { windowsHide: true })
    let buf = ''
    proc.stdout.setEncoding('utf8') // une las letras de varios bytes aunque lleguen partidas entre dos trozos
    proc.stdout.on('data', (d) => {
      buf += d
      const lines = buf.split('\n')
      buf = lines.pop()
      for (const l of lines) {
        try { send('telemetry:event', JSON.parse(l)) } catch { /* línea a medias o ruido de PowerShell */ }
      }
    })
    proc.on('error', () => fail('reader'))
    proc.on('exit', () => fail('reader')) // los lectores no terminan solos (salvo camiones sin SimHub)
    return () => proc.kill()
  }
  const rbrNames = createRbrNames(rbrRoot)
  return {
    ac: (fail) => {
      const socket = dgram.createSocket('udp4')
      let timer
      socket.on('error', () => fail('port'))
      socket.on('message', (msg) => {
        send('telemetry:packet', new Uint8Array(msg))
        if (msg.length === 408) socket.send(request(2), AC_PORT, '127.0.0.1') // tras el saludo, pedir un aviso por vuelta
      })
      socket.bind(0, () => {
        const hello = () => socket.send(request(0), AC_PORT, '127.0.0.1', () => {})
        hello()
        timer = setInterval(hello, RETRY_MS)
      })
      return () => {
        clearInterval(timer)
        try { socket.close() } catch { /* ya cerrado */ }
      }
    },
    // BeamNG.drive manda OutGauge (4444) y OutSim (4445); la hora se anota al llegar, en la página puede haber retraso
    beamng: udp([[4444, 'gauge'], [4445, 'sim']], (msg, tag) => send('telemetry:udp', { tag, ts: performance.now(), bytes: new Uint8Array(msg) })),
    // Richard Burns Rally: el paquete se reenvía tal cual, con el coche y el tramo que dicen los archivos del juego
    rbr: udp([[RBR_PORT, 'rbr']], (msg, tag) => {
      if (msg.length === 664) send('telemetry:udp', { tag, ts: performance.now(), bytes: new Uint8Array(msg), ...rbrNames(msg) })
    }),
    shm: reader('shm.ps1'), // Assetto Corsa, ACC, AC Rally, AC EVO
    iracing: reader('iracing.ps1'),
    rf2: reader('rf2.ps1'), // rFactor 2 y Le Mans Ultimate
    r3e: reader('r3e.ps1'), // RaceRoom
    ams2: reader('ams2.ps1'), // Automobilista 2
    truck: reader('truck.ps1'), // ETS2 y ATS
  }
}

/**
 * Arranca la escucha; `send(channel, data)` entrega a la página lo que llega. Devuelve una función para pararla, con
 * `restart(ids)`: vuelve a conectar esas fuentes y, pasado un momento, dice cuál no ha podido ({} = todas bien).
 */
function startTelemetry(send, rbrRoot = () => undefined) {
  const all = sources(send, rbrRoot)
  const running = {}
  const start = (id) => {
    running[id]?.stop()
    const run = { problem: undefined, stop: () => {} }
    running[id] = run
    run.stop = all[id]((problem) => { run.problem = problem })
  }
  Object.keys(all).forEach(start)
  const stop = () => Object.values(running).forEach((r) => r.stop())
  stop.restart = async (ids, waitMs = 1500) => {
    const known = ids.filter((id) => Object.hasOwn(all, id))
    known.forEach((id) => running[id].stop())
    await new Promise((r) => setTimeout(r, 300)) // los puertos tardan un momento en quedar libres
    known.forEach(start)
    await new Promise((r) => setTimeout(r, waitMs))
    return Object.fromEntries(known.filter((id) => running[id].problem).map((id) => [id, running[id].problem]))
  }
  return stop
}

module.exports = { startTelemetry }
