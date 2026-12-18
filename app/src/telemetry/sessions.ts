import type { TelemetrySession } from '../domain/types'

/** Una muestra en directo del juego, ya en el formato común. */
export interface LiveSample {
  game: string
  kmh: number
  gas?: number
  brake?: number
  steer?: number
  gear?: number
  /** Distancia recorrida en la sesión del juego (m). */
  dist: number
}

const STEP_MS = 250 // se guarda una muestra cada cuarto de segundo: suficiente para ver la conducción sin llenar el disco
const GAP_MS = 6000 // sin datos durante 6 s (juego cerrado, menús…) la sesión se da por terminada
const MIN_MS = 30_000 // una sesión de menos de medio minuto no vale la pena guardarla
const MAX_FRAMES = 3 * 3600 * (1000 / STEP_MS) // tope de tres horas
const r = (n: number, d = 0) => Math.round(n * 10 ** d) / 10 ** d
const pct = (v?: number) => r(Math.min(1, Math.max(-1, v ?? 0)) * 100)

interface Draft {
  game: string
  startedAt: number
  last: number
  lastFrame: number
  lastDist: number
  distM: number
  maxKmh: number
  car?: string
  track?: string
  frames: number[][]
}

/**
 * Va juntando las muestras en directo en una sesión y, cuando acaba (el juego deja de mandar datos o cambia), la entrega a `save`.
 * `meta` da el coche y el circuito que se conocen en ese momento.
 */
export function createSessionRecorder(save: (s: TelemetrySession) => Promise<unknown>, meta: () => { car?: string; track?: string }) {
  let cur: Draft | undefined

  const finish = () => {
    const d = cur
    cur = undefined
    if (!d || d.last - d.startedAt < MIN_MS || d.frames.length < 20) return
    void save({ id: crypto.randomUUID(), game: d.game, car: d.car, track: d.track, startedAt: d.startedAt, endedAt: d.last, maxKmh: r(d.maxKmh), distanceKm: r(d.distM / 1000, 2), frames: d.frames })
  }

  return {
    sample(s: LiveSample, now = Date.now()): void {
      if (!Number.isFinite(s.kmh)) return
      if (cur && (s.game !== cur.game || now - cur.last > GAP_MS)) finish()
      const m = meta()
      cur ??= { game: s.game, startedAt: now, last: now, lastFrame: -Infinity, lastDist: s.dist, distM: 0, maxKmh: 0, frames: [] }
      const d = cur
      const step = s.dist - d.lastDist
      if (step > 0 && step < 1000) d.distM += step // un salto grande (reinicio de la sesión del juego) no suma
      d.lastDist = s.dist
      d.last = now
      d.car = m.car ?? d.car
      d.track = m.track ?? d.track
      if (s.kmh > d.maxKmh) d.maxKmh = s.kmh
      if (now - d.lastFrame >= STEP_MS && d.frames.length < MAX_FRAMES) {
        d.lastFrame = now
        d.frames.push([r((now - d.startedAt) / 1000, 2), r(s.kmh), Math.max(0, pct(s.gas)), Math.max(0, pct(s.brake)), pct(s.steer), s.gear ?? 0])
      }
    },
    /** Llamar cada pocos segundos: cierra la sesión si el juego dejó de mandar datos. */
    tick(now = Date.now()): void {
      if (cur && now - cur.last > GAP_MS) finish()
    },
    end: finish,
  }
}
