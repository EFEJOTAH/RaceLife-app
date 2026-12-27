// Lo que se repite de una vuelta a otra y de un circuito a otro: los errores que ya son costumbre y lo regular que eres.
import type { LapTrace } from '../domain/types'
import { causes, type FaultType } from './causes'
import { byWeight, costOf } from './diagnosis'

export interface Habit { type: FaultType; /** vueltas en las que sale */ laps: number; circuits: number; /** lo que cuesta de media en cada vuelta en la que sale */ lossMs: number }
export interface Habits { /** vueltas miradas */ of: number; list: Habit[] }

const WORTH_MS = 40
const RECENT = 24 // cada comparación cuesta unos milisegundos; lo de hace mucho ya no es costumbre
/** Lo que no es una costumbre: un susto, algo del coche o la diferencia sin causa. */
const NOT_HABIT = /^(trompo o parada|algo más lento|más lento en|menos velocidad punta|arrastras la salida)/

/** Los errores que repites en tus últimas vueltas, cada una comparada con tu mejor vuelta de ese coche en ese circuito. */
export function habits(all: LapTrace[]): Habits {
  const mine = all.filter((t) => !t.driver && !t.rival && !t.profile.origin)
  const best = new Map<string, LapTrace>(), key = (t: LapTrace) => `${t.circuitId}|${t.vehicleId}`
  for (const t of mine) if (t.ms < (best.get(key(t))?.ms ?? Infinity)) best.set(key(t), t)
  const seen = new Map<FaultType, { laps: number; circuits: Set<string>; loss: number }>()
  let of = 0
  for (const t of mine.filter((x) => best.get(key(x)) !== x).sort((a, b) => b.at - a.at).slice(0, RECENT)) {
    const rows = causes(t.profile, best.get(key(t))!.profile, { sameCar: true })
    if (!rows.length) continue
    of++
    const lap = new Map<FaultType, number>()
    for (const r of rows) {
      const top = costOf(r) >= WORTH_MS ? byWeight(r).find((f) => !NOT_HABIT.test(f.type)) : undefined
      if (top) lap.set(top.type, (lap.get(top.type) ?? 0) + costOf(r))
    }
    for (const [type, loss] of lap) {
      const s = seen.get(type) ?? { laps: 0, circuits: new Set<string>(), loss: 0 }
      s.laps++; s.loss += loss; s.circuits.add(t.circuitId)
      seen.set(type, s)
    }
  }
  const list = [...seen].filter(([, s]) => s.laps >= 2 && s.laps >= of / 4).map(([type, s]) => ({ type, laps: s.laps, circuits: s.circuits.size, lossMs: Math.round(s.loss / s.laps) }))
  return { of, list: list.sort((a, b) => b.laps * b.lossMs - a.laps * a.lossMs).slice(0, 3) }
}

export interface Pace { laps: number; /** lo que va tu vuelta normal por detrás de la mejor */ gapMs: number; /** entre qué tiempos cae la mitad de tus vueltas */ spreadMs: number; level: 'steady' | 'fair' | 'rough' }

/** Lo regular que has sido en una sesión. Con la mediana: una vuelta con tráfico o un error no cambia el resultado. */
export function pace(times: number[]): Pace | undefined {
  const timed = times.filter((t) => t > 0), best = Math.min(...timed)
  const v = timed.filter((t) => t <= best * 1.07).sort((a, b) => a - b)
  if (v.length < 5) return undefined
  const at = (q: number) => { const i = (v.length - 1) * q, k = Math.floor(i); return v[k] + (v[Math.min(k + 1, v.length - 1)] - v[k]) * (i - k) }
  const gapMs = Math.round(at(0.5) - best), spreadMs = Math.round(at(0.75) - at(0.25))
  const share = Math.max(gapMs, spreadMs) / best
  return { laps: v.length, gapMs, spreadMs, level: share <= 0.005 ? 'steady' : share <= 0.012 ? 'fair' : 'rough' }
}
