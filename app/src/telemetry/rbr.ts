import type { Sample } from './run'

/**
 * Richard Burns Rally con el plugin NGP (el de RallySimFans) manda por UDP un paquete de 664 bytes, solo mientras se conduce. El
 * formato está en `Plugins/NGP/sdk/rbr.telemetry.data.TelemetryData.h` del propio juego. Los nombres del coche y del tramo no van
 * en el paquete: los añade la app de escritorio (desktop/rbr.cjs) leyendo los archivos del juego.
 */
export const RBR_SIM = 'Richard Burns Rally'
const PACKET = 664
const FRAME_EVERY_MS = 15 // como mucho unas 60 muestras por segundo, como el resto de juegos
const MAX_STEP_M = 50 // un salto mayor entre dos paquetes es una recolocación del coche, no metros rodados

export interface RbrPacket {
  /** pasos de física desde que se cargó el tramo: si baja, se ha reiniciado */
  steps: number
  stage: number
  /** cronómetro del tramo (s) */
  raceTime: number
  /** metros que quedan hasta la meta; 0 o menos una vez cruzada */
  toEnd: number
  steer: number
  gas: number
  brake: number
  /** 0 = marcha atrás, 1 = punto muerto, 2 = primera… */
  gear: number
  /** ranura del coche (0–7) */
  slot: number
  kmh: number
  /** plano del suelo; la altura (Z del juego) no hace falta */
  x: number
  z: number
  rpm: number
}

export function parseRbr(bytes: Uint8Array): RbrPacket | undefined {
  if (bytes.byteLength !== PACKET) return undefined
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const f = (o: number) => v.getFloat32(o, true)
  const p = {
    steps: v.getUint32(0, true),
    stage: v.getInt32(4, true),
    raceTime: f(12),
    toEnd: f(20),
    steer: f(24),
    gas: f(28),
    brake: f(32),
    gear: v.getInt32(44, true),
    slot: v.getInt32(56, true),
    kmh: Math.abs(f(60)), // shortcut: con RBR en millas llegaría en mph; convertir si alguien lo usa así
    x: f(64),
    z: f(68),
    rpm: f(136),
  }
  return [p.raceTime, p.toEnd, p.kmh, p.x, p.z].every(Number.isFinite) ? p : undefined
}

export interface RbrNames {
  car?: string
  track?: string
}
type Stage = { car: string; track: string }
export type RbrOut = {
  start(s: Stage): void
  /** `finished`: ya se cruzó la meta; se enseña en directo pero no cuenta para la vuelta */
  frame(s: Sample, finished: boolean): void
  finish(s: Stage & { ms: number; attempt: number }): void
  /** se reinició o se cambió de tramo sin llegar a meta */
  retire(s: Stage & { ms: number }): void
}

/** Convierte los paquetes en muestras del formato común y avisa de salida, meta y abandono. */
export function createRbr(out: RbrOut) {
  let prev: RbrPacket | undefined
  let stage: Stage = { car: '', track: '' }
  let dist = 0
  let finishMs: number | undefined
  let ahead = false // se ha visto el coche antes de la meta: sin eso no se da por terminado
  let lastFrame = -Infinity
  let attempt = 0
  return {
    packet(bytes: Uint8Array, names: RbrNames, ts: number): void {
      const p = parseRbr(bytes)
      if (!p || (p.x === 0 && p.z === 0)) return
      const restarted = !prev || p.steps < prev.steps || p.stage !== prev.stage || p.slot !== prev.slot || (p.raceTime <= 0 && prev.raceTime > 0)
      if (restarted) {
        // shortcut: si se cierra RBR a mitad de tramo, ese abandono solo se guarda al empezar el siguiente
        if (prev && finishMs === undefined && prev.raceTime > 0) out.retire({ ...stage, ms: Math.round(prev.raceTime * 1000) })
        stage = { car: names.car || `Coche ${p.slot}`, track: names.track || `Tramo ${p.stage}` }
        dist = 0
        finishMs = undefined
        ahead = false
        lastFrame = -Infinity
        attempt++
        out.start(stage)
      } else if (prev && finishMs === undefined) {
        const step = Math.hypot(p.x - prev.x, p.z - prev.z)
        if (step < MAX_STEP_M) dist += step
      }
      if (p.toEnd > 0) ahead = true
      // shortcut: la meta se da por cruzada cuando no quedan metros; sin comprobar todavía conduciendo con el juego real
      const crossed = finishMs === undefined && ahead && p.raceTime > 0 && p.toEnd <= 0
      if (crossed) finishMs = Math.round(p.raceTime * 1000)
      prev = p
      if (crossed || ts - lastFrame >= FRAME_EVERY_MS) {
        lastFrame = ts
        const clock = finishMs ?? Math.max(0, Math.round(p.raceTime * 1000))
        out.frame({ dist, x: p.x, z: p.z, kmh: p.kmh, gas: p.gas, brake: p.brake, steer: p.steer, gear: p.gear, rpm: p.rpm, ts, clock }, finishMs !== undefined && !crossed)
      }
      if (crossed) out.finish({ ...stage, ms: finishMs!, attempt })
    },
  }
}
