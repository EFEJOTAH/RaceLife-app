// La telemetría de los rivales más rápidos de cada sesión: el lector manda la vuelta de un rival cuando mejora su tiempo y aquí se queda con
// las mejores, para compararlas con la tuya en Telemetría.
import { buildProfile, type LapProfile, type RawFrame } from '../analysis/profile'
import { RIVAL, saveRivalTraces } from '../db/repo'
import type { LapTrace } from '../domain/types'
import { isoDay } from '../lib/format'
import { circuitIdOf } from './record'
import { sessionOf } from './keeper'
import { modelOf } from './gamePhotos'
import { carFromId } from './ac'

/** Aviso del lector: `f` son las muestras seguidas, con `COLS` números cada una; `mine`, la categoría en la que corres tú. */
export interface RivalLap { game: string; track?: string; session: number; id: number; ms: number; driver: string; car: string; cls?: string; mine?: string; f: number[]; cond?: LapTrace['cond'] }

const COLS = 10 // metros, ms, km/h, gas, freno, volante, marcha, x, z, rpm
const KEEP = 5
const MAX_ERROR = 0.005 // lo medido y el tiempo oficial: más de medio segundo en una vuelta de 1:40 es un corte de red o una pausa
const G = 9.81

/** La vuelta remuestreada. Lo que el juego no da de los demás se calcula: la velocidad, con lo recorrido; dónde frena, con lo que pierde. */
export function rivalProfile(f: number[], ms: number): { profile: LapProfile; pedals: boolean } | undefined {
  const raw: RawFrame[] = []
  for (let i = 0; i + COLS <= f.length; i += COLS) {
    const [d, t, kmh, gas, brake, steer, gear, x, z, rpm] = f.slice(i, i + COLS)
    raw.push({ d, t, kmh, gas, brake, steer, gear, x, z, rpm })
  }
  const took = raw.length ? raw[raw.length - 1].t - raw[0].t : 0
  if (Math.abs(took / ms - 1) > MAX_ERROR) return undefined
  const t0 = raw[0].t
  for (const s of raw) s.t = ((s.t - t0) * ms) / took // dura justo lo que dice el juego
  const around = (i: number, by: number) => [raw[Math.max(0, i - by)], raw[Math.min(raw.length - 1, i + by)]] as const
  if (!raw.some((s) => s.kmh > 1)) raw.forEach((s, i) => { const [a, b] = around(i, 3); s.kmh = b.t > a.t ? ((b.d - a.d) / (b.t - a.t)) * 3600 : 0 })
  const pedals = raw.some((s) => s.gas > 0.05)
  if (!pedals) {
    const lost = raw.map((_, i) => { const [a, b] = around(i, 2); return b.t > a.t ? (a.kmh - b.kmh) / 3.6 / ((b.t - a.t) / 1000) / G : 0 })
    raw.forEach((s, i) => { s.brake = Math.min(1, Math.max(0, lost[i] - 0.5)) }) // solo por levantar el pie ya se pierde hasta medio g
  }
  const profile = buildProfile(raw)
  return profile && { profile, pedals }
}

/** iRacing no dice dónde está cada rival, solo por qué parte de la vuelta va: en el mapa se pone sobre tu trazada. */
export function onMyLine(rival: LapProfile, mine: LapProfile): LapProfile {
  if (rival.x.some((v) => v !== 0)) return rival
  const at = (a: number[]) => rival.x.map((_, i) => a[Math.round((i / Math.max(1, rival.x.length - 1)) * (a.length - 1))])
  return { ...rival, x: at(mine.x), z: at(mine.z) }
}

/** Primero los de tu categoría; dentro de cada una, por tiempo. */
export const fastest = (laps: LapTrace[], mine?: string): LapTrace[] => {
  const other = (t: LapTrace) => (mine && t.rival?.cls !== mine ? 1 : 0)
  return [...laps].sort((a, b) => other(a) - other(b) || a.ms - b.ms).slice(0, KEEP)
}

export function createRivalLaps() {
  let top: LapTrace[] = []
  let last: RivalLap | undefined
  let queue: Promise<unknown> = Promise.resolve()

  async function save(): Promise<void> {
    if (!last || !top.length) return
    // el circuito nace con tu primera vuelta en él: hasta entonces se guardan en memoria
    const circuitId = await circuitIdOf(sessionOf(last.car, last.track), last.game)
    if (circuitId) await saveRivalTraces(circuitId, last.session, top.map((t) => ({ ...t, circuitId })))
  }
  const enqueue = (job: () => Promise<unknown>) => (queue = queue.then(job).catch(() => undefined)) // un rival perdido no debe estorbar a tus vueltas

  return {
    lap: (e: RivalLap) => enqueue(async () => {
      const made = rivalProfile(e.f, e.ms)
      if (!made) return
      if (last?.session !== e.session || last.game !== e.game) top = []
      last = { ...e, f: [] }
      const { make, model } = carFromId(await modelOf(e.car, e.game))
      const now = new Date()
      const trace: LapTrace = {
        id: `rival-${e.session}-${e.id}`, activityId: RIVAL, vehicleId: RIVAL, circuitId: '', lap: 1, ms: e.ms, date: isoDay(now), at: now.getTime(), driver: e.driver || 'Rival',
        profile: made.profile, rival: { session: e.session, car: `${make} ${model}`.trim(), cls: e.cls ?? '', pedals: made.pedals }, cond: e.cond,
      }
      const next = fastest([...top.filter((t) => t.id !== trace.id), trace], e.mine)
      if (!next.includes(trace)) return
      top = next
      await save()
    }),
    /** Tras guardar una vuelta tuya: ya hay circuito donde ponerlas. */
    flush: () => enqueue(save),
  }
}
