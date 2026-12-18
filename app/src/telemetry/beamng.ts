import { createLapDetector } from './lapDetector'
import type { Sample } from './run'

/**
 * BeamNG.drive manda su telemetría por UDP (Opciones → Otros → Protocolos): OutGauge (puerto 4444: velocidad, pedales, marcha) y
 * MotionSim, u OutSim en versiones antiguas (puerto 4445: posición). No manda tiempos de vuelta ni el nombre del mapa: las vueltas
 * se detectan por la posición.
 */
export const BEAMNG_GAUGE_PORT = 4444
export const BEAMNG_SIM_PORT = 4445
export const BEAMNG_SIM = 'BeamNG.drive'

export interface OutGauge {
  /** código del coche (4 letras) */
  car: string
  /** 0 = marcha atrás, 1 = punto muerto, 2 = primera… (igual que en Assetto Corsa) */
  gear: number
  kmh: number
  rpm: number
  gas: number
  brake: number
}

/** Paquete OutGauge de 92 o 96 bytes (con o sin el identificador final). */
export function parseOutGauge(bytes: Uint8Array): OutGauge | undefined {
  if (bytes.byteLength !== 92 && bytes.byteLength !== 96) return undefined
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const car = String.fromCharCode(...bytes.slice(4, 8)).replace(/\0+$/, '').trim()
  const kmh = v.getFloat32(12, true) * 3.6
  if (!Number.isFinite(kmh)) return undefined
  return { car, gear: v.getUint8(10), kmh, rpm: v.getFloat32(16, true), gas: v.getFloat32(48, true), brake: v.getFloat32(52, true) }
}

export interface OutSim {
  x: number
  y: number
  z: number
}

/**
 * Posición en el mundo (z es la altura). MotionSim («BNG1», 88 bytes) la trae tras la marca; el OutSim antiguo (64 o 68 bytes), en
 * los últimos 12 bytes antes del identificador.
 */
export function parseOutSim(bytes: Uint8Array): OutSim | undefined {
  const motion = bytes.byteLength === 88 && String.fromCharCode(...bytes.slice(0, 4)) === 'BNG1'
  if (!motion && bytes.byteLength !== 64 && bytes.byteLength !== 68) return undefined
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const o = motion ? 4 : 52
  const p = { x: v.getFloat32(o, true), y: v.getFloat32(o + 4, true), z: v.getFloat32(o + 8, true) }
  return Number.isFinite(p.x) && Number.isFinite(p.y) ? p : undefined
}

const FRAME_EVERY_MS = 15 // como mucho unas 60 muestras por segundo, como el resto de juegos

/** Junta OutGauge y la posición en muestras del formato común y detecta las vueltas. `now` es un reloj en ms. */
export function createBeamNg(out: { frame: (s: Sample) => void; lap: (l: { lap: number; ms: number; at: number; car: string }) => void }) {
  let gauge: OutGauge | undefined
  let dist = 0
  let last: { x: number; y: number } | undefined
  let lastFrame = -Infinity
  const detector = createLapDetector()
  return {
    gauge(bytes: Uint8Array): void {
      gauge = parseOutGauge(bytes) ?? gauge
    },
    sim(bytes: Uint8Array, now: number): void {
      const s = parseOutSim(bytes)
      if (!s || !gauge) return
      if (last) dist += Math.hypot(s.x - last.x, s.y - last.y)
      last = { x: s.x, y: s.y }
      const lap = detector.update({ x: s.x, z: s.y, ts: now, kmh: gauge.kmh })
      if (now - lastFrame >= FRAME_EVERY_MS) {
        lastFrame = now
        out.frame({ dist, x: s.x, z: s.y, kmh: gauge.kmh, gas: gauge.gas, brake: gauge.brake, gear: gauge.gear, rpm: gauge.rpm, ts: now })
      }
      if (lap) out.lap({ ...lap, car: gauge.car })
    },
    reset(): void {
      detector.reset()
      dist = 0
      last = undefined
    },
  }
}
