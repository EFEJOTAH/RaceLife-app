import { buildProfile, type LapProfile, type RawFrame } from '../analysis/profile'
import type { LatLon } from '../lib/geo'

/** Cronómetro de vueltas con el GPS del móvil: meta como una línea que se cruza, sectores, diferencia en vivo y exportación. */

export interface GpsFix {
  lat: number
  lon: number
  /** ms */
  ts: number
  /** m/s, si el móvil la da */
  speed?: number | null
  accuracy?: number
}

/** Una línea de meta o de salida: un punto y el rumbo con el que se cruza (radianes desde el este, hacia el norte). */
export interface Gate {
  lat: number
  lon: number
  heading: number
  /** true: el rumbo es de un mapa y no se sabe en qué sentido se rueda; vale cruzarla en cualquiera */
  anyWay?: boolean
}

export type Mode = 'loop' | 'sprint'

export interface GpsLap {
  ms: number
  sectors: number[]
  profile: LapProfile
  maxKmh: number
  distanceM: number
  /** reloj del GPS (ms) al empezar la vuelta */
  startedAt: number
}

export interface LiveLap {
  running: boolean
  /** número de la vuelta en curso (o de la siguiente) */
  lapNo: number
  /** reloj del GPS al empezar la vuelta en curso */
  startTs?: number
  distanceM: number
  kmh: number
  /** + = vas más lento que la referencia */
  deltaMs?: number
  gLon: number
  gLat: number
  pos?: { x: number; z: number }
  hasStart: boolean
  hasFinish: boolean
}

const M_LAT = 110540
const M_LON = 111320
const G = 9.81
const MAX_ACCURACY_M = 30
const MAX_SPEED_MS = 110
const GATE_HALF_M = 30 // media anchura de la línea: cubre la pista y el error del GPS
const MIN_LAP_M = 200 // un cruce antes de esto es ruido del GPS junto a la línea
const REF_FAR_M = 60 // más lejos que esto de la referencia no hay diferencia que dar

const cosLat = (o: LatLon) => Math.cos((o[0] * Math.PI) / 180)

/** Metros al este (x) y al norte (z) del origen. */
export const toLocal = (o: LatLon, lat: number, lon: number) => ({ x: (lon - o[1]) * cosLat(o) * M_LON, z: (lat - o[0]) * M_LAT })
export const toLatLon = (o: LatLon, x: number, z: number): LatLon => [o[0] + z / M_LAT, o[1] + x / (cosLat(o) * M_LON)]

type XZ = { x: number; z: number }

/** Fracción (0–1) del paso a→b en la que se cruza la línea, o undefined si no se cruza. */
function crossing(origin: LatLon, gate: Gate, a: XZ, b: XZ): number | undefined {
  const p = toLocal(origin, gate.lat, gate.lon)
  const ux = Math.cos(gate.heading)
  const uz = Math.sin(gate.heading)
  const sa = (a.x - p.x) * ux + (a.z - p.z) * uz
  const sb = (b.x - p.x) * ux + (b.z - p.z) * uz
  const forward = sa < 0 && sb >= 0
  if (!forward && !(gate.anyWay && sa > 0 && sb <= 0)) return undefined
  const k = sa / (sa - sb)
  const side = (a.x + (b.x - a.x) * k - p.x) * -uz + (a.z + (b.z - a.z) * k - p.z) * ux
  return Math.abs(side) <= GATE_HALF_M ? k : undefined
}

/** Tres sectores de la misma longitud, sacados de la vuelta ya medida. */
export function sectorsOf(p: LapProfile, ms: number): number[] {
  const n = p.t.length
  const a = Math.max(1, Math.min(ms - 2, p.t[Math.floor(n / 3)]))
  const b = Math.max(a + 1, Math.min(ms - 1, p.t[Math.floor((2 * n) / 3)]))
  return [a, b - a, ms - b]
}

/** Tiempo de la vuelta de referencia en el punto de ella más cercano a `pos`. */
function refTime(ref: LapProfile, off: XZ, pos: XZ, from: number): { i: number; t: number } | undefined {
  const search = (lo: number, hi: number) => {
    let best: { d: number; i: number; t: number } | undefined
    for (let i = lo; i < hi; i++) {
      const ax = ref.x[i] + off.x
      const az = ref.z[i] + off.z
      const dx = ref.x[i + 1] + off.x - ax
      const dz = ref.z[i + 1] + off.z - az
      const k = Math.max(0, Math.min(1, ((pos.x - ax) * dx + (pos.z - az) * dz) / (dx * dx + dz * dz || 1)))
      const d = Math.hypot(pos.x - ax - dx * k, pos.z - az - dz * k)
      if (!best || d < best.d) best = { d, i, t: ref.t[i] + (ref.t[i + 1] - ref.t[i]) * k }
    }
    return best
  }
  const last = ref.t.length - 1
  let hit = search(Math.max(0, from - 5), Math.min(last, from + 60))
  if (!hit || hit.d > REF_FAR_M) hit = search(0, last)
  return hit && hit.d <= REF_FAR_M ? hit : undefined
}

export function createLapTimer(opts: { mode: Mode; start?: Gate; finish?: Gate; ref?: LapProfile }) {
  let { start, finish, ref } = opts
  let origin: LatLon | undefined = start ? [start.lat, start.lon] : undefined
  let prev: (XZ & { ts: number; kmh: number; heading?: number }) | undefined
  let run: { startTs: number; dist: number; maxKmh: number; frames: RawFrame[]; refI: number } | undefined
  /** meta puesta con el coche parado: el rumbo se fija al arrancar */
  let armed: { which: 'start' | 'finish'; x: number; z: number } | undefined
  let lapNo = 1
  const live: LiveLap = { running: false, lapNo: 1, distanceM: 0, kmh: 0, gLon: 0, gLat: 0, hasStart: !!start, hasFinish: !!finish }

  const frame = (d: number, t: number, kmh: number, brake: number, p: XZ): RawFrame => ({ d, t, kmh, brake, gas: 0, steer: 0, gear: 0, x: p.x, z: p.z })

  /** Empieza una vuelta en el punto `c`; `after` es la posición ya leída más allá de la línea, si la hay. */
  function begin(c: XZ & { ts: number; kmh: number }, after?: { p: XZ; ts: number; kmh: number; dist: number; brake: number }) {
    run = { startTs: c.ts, dist: 0, maxKmh: c.kmh, frames: [frame(0, 0, c.kmh, 0, c)], refI: 0 }
    if (!after) return
    run.dist = after.dist
    run.maxKmh = Math.max(c.kmh, after.kmh)
    run.frames.push(frame(after.dist, after.ts - c.ts, after.kmh, after.brake, after.p))
  }

  function close(ts: number): GpsLap | undefined {
    const r = run!
    run = undefined
    const profile = buildProfile(r.frames)
    const ms = Math.round(ts - r.startTs)
    if (!profile || ms <= 0) return undefined
    profile.origin = origin
    lapNo++
    return { ms, sectors: sectorsOf(profile, ms), profile, maxKmh: Math.round(r.maxKmh * 10) / 10, distanceM: Math.round(r.dist), startedAt: Math.round(r.startTs) }
  }

  return {
    push(fix: GpsFix): { lap?: GpsLap } {
      if (![fix.lat, fix.lon, fix.ts].every(Number.isFinite) || (fix.accuracy ?? 0) > MAX_ACCURACY_M) return {}
      origin ??= [fix.lat, fix.lon]
      const p = toLocal(origin, fix.lat, fix.lon)
      const a = prev
      const dt = a ? (fix.ts - a.ts) / 1000 : 0
      if (a && dt <= 0) return {}
      const step = a ? Math.hypot(p.x - a.x, p.z - a.z) : 0
      if (a && step / dt > MAX_SPEED_MS) return {}
      const kmh = (fix.speed != null && fix.speed >= 0 ? fix.speed : a ? step / dt : 0) * 3.6
      const heading = a && step > 2 ? Math.atan2(p.z - a.z, p.x - a.x) : a?.heading
      const gLon = a ? (kmh - a.kmh) / 3.6 / dt / G : 0
      const turn = a?.heading !== undefined && heading !== undefined ? Math.atan2(Math.sin(heading - a.heading), Math.cos(heading - a.heading)) : 0
      Object.assign(live, { kmh, pos: p, gLon, gLat: a ? ((kmh / 3.6) * turn) / dt / G : 0 })
      prev = { ...p, ts: fix.ts, kmh, heading }

      if (armed && Math.hypot(p.x - armed.x, p.z - armed.z) >= 8) {
        const [lat, lon] = toLatLon(origin, armed.x, armed.z)
        const gate = { lat, lon, heading: Math.atan2(p.z - armed.z, p.x - armed.x) }
        if (armed.which === 'start') {
          start = gate
          // salida parado: el tiempo corre desde la última posición quieta
          if (a) begin(a, { p, ts: fix.ts, kmh, dist: step, brake: 0 })
        } else finish = gate
        armed = undefined
        return {}
      }
      if (!a) return {}

      // el frenado se estima de la deceleración: el GPS no ve los pedales
      const brake = gLon < -0.15 ? Math.min(1, -gLon) : 0
      const endGate = opts.mode === 'loop' ? start : finish
      const kEnd = run && endGate && run.dist + step >= MIN_LAP_M ? crossing(origin, endGate, a, p) : undefined
      const between = (k: number) => ({ x: a.x + (p.x - a.x) * k, z: a.z + (p.z - a.z) * k, ts: a.ts + (fix.ts - a.ts) * k, kmh: a.kmh + (kmh - a.kmh) * k })

      let lap: GpsLap | undefined
      if (run && endGate && kEnd !== undefined) {
        const c = between(kEnd)
        run.dist += step * kEnd
        run.frames.push(frame(run.dist, c.ts - run.startTs, c.kmh, brake, c))
        endGate.anyWay = false
        lap = close(c.ts)
        if (opts.mode === 'loop') begin(c, { p, ts: fix.ts, kmh, dist: step * (1 - kEnd), brake })
      } else if (run) {
        run.dist += step
        run.maxKmh = Math.max(run.maxKmh, kmh)
        run.frames.push(frame(run.dist, fix.ts - run.startTs, kmh, brake, p))
      } else if (start && kmh > 5) {
        const k = crossing(origin, start, a, p)
        if (k !== undefined) {
          start.anyWay = false
          begin(between(k), { p, ts: fix.ts, kmh, dist: step * (1 - k), brake })
        }
      }

      live.deltaMs = undefined
      if (run && ref?.origin) {
        const hit = refTime(ref, toLocal(origin, ref.origin[0], ref.origin[1]), p, run.refI)
        if (hit) {
          run.refI = hit.i
          live.deltaMs = Math.round(fix.ts - run.startTs - hit.t)
        }
      }
      return { lap }
    },

    /** «Meta aquí»: pone la línea donde está el coche ahora. En marcha, la vuelta empieza en ese momento. */
    mark(which: 'start' | 'finish'): boolean {
      if (!prev || !origin) return false
      if (prev.kmh > 10 && prev.heading !== undefined) {
        const [lat, lon] = toLatLon(origin, prev.x, prev.z)
        const gate = { lat, lon, heading: prev.heading }
        if (which === 'start') {
          start = gate
          begin(prev)
        } else finish = gate
      } else {
        armed = { which, x: prev.x, z: prev.z }
        if (which === 'start') {
          start = undefined
          run = undefined
        }
      }
      return true
    },

    /** La mejor vuelta pasa a ser la referencia de la diferencia en vivo. */
    setRef(p: LapProfile) {
      ref = p
    },

    gates: () => ({ start, finish }),
    origin: () => origin,

    state(): LiveLap {
      return { ...live, running: !!run, lapNo, startTs: run?.startTs, distanceM: run?.dist ?? 0, hasStart: !!start || armed?.which === 'start', hasFinish: !!finish || armed?.which === 'finish' }
    },
  }
}

const pad = (n: number, w: number) => String(n).padStart(w, '0')
const signed = (n: number, int: number, dec: number) => `${n < 0 ? '-' : '+'}${Math.abs(n).toFixed(dec).padStart(int + dec + 1, '0')}`

/** Fichero .vbo (VBOX) para Circuit Tools y otros programas de análisis: latitud y longitud en minutos, el oeste en positivo. */
export function toVbo(laps: { profile: LapProfile; startedAt: number }[]): string {
  const rows: string[] = []
  for (const { profile: p, startedAt } of laps) {
    if (!p.origin) continue
    const n = p.t.length
    for (let i = 0; i < n; i++) {
      const [lat, lon] = toLatLon(p.origin, p.x[i], p.z[i])
      const d = new Date(startedAt + p.t[i])
      const a = Math.min(i, n - 2)
      const h = (Math.atan2(p.x[a + 1] - p.x[a], p.z[a + 1] - p.z[a]) * 180) / Math.PI
      const time = `${pad(d.getUTCHours(), 2)}${pad(d.getUTCMinutes(), 2)}${pad(d.getUTCSeconds(), 2)}.${pad(d.getUTCMilliseconds(), 3)}`
      rows.push(`007 ${time} ${signed(lat * 60, 5, 5)} ${signed(-lon * 60, 5, 5)} ${p.speed[i].toFixed(3).padStart(7, '0')} ${((h + 360) % 360).toFixed(2).padStart(6, '0')} +0000.00`)
    }
  }
  return [
    'File created by RaceLife', '',
    '[header]', 'satellites', 'time', 'latitude', 'longitude', 'velocity kmh', 'heading', 'height', '',
    '[column names]', 'sats time lat long velocity heading height', '',
    '[data]', ...rows, '',
  ].join('\r\n')
}
