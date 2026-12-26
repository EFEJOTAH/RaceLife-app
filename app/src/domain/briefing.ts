// El repaso antes de correr en un circuito: lo que sueles hacer allí con un coche. Todo medido; lo que falta no se inventa.
import type { Activity } from './types'

export interface Briefing {
  vehicleId: string
  best: number
  /** tu ritmo de siempre: la vuelta del medio de las últimas tandas */
  pace: number
  /** lo que se separan tus vueltas de ese ritmo */
  swing: number
  /** litros por vuelta medidos; falta si el juego no los da */
  litres?: number
}
const middle = (v: number[]) => { const s = [...v].sort((a, b) => a - b), i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2 }
const RECENT = 4

/** Los coches con vueltas en esas tandas, el último que has llevado primero. */
export const carsHere = (acts: Activity[]): string[] => [...new Set(acts.filter((a) => a.lapTimes?.length).sort((a, b) => b.date.localeCompare(a.date)).map((a) => a.vehicleId))]

/** `acts`: las tandas en ese circuito. Sin coche, el último que has llevado. */
export function briefing(acts: Activity[], vehicleId = carsHere(acts)[0]): Briefing | undefined {
  const mine = acts.filter((a) => a.vehicleId === vehicleId && a.lapTimes?.length).sort((a, b) => b.date.localeCompare(a.date))
  if (!mine.length) return undefined
  const best = Math.min(...mine.flatMap((a) => a.lapTimes!))
  // las vueltas de salida, de boxes o con un trompo no cuentan para el ritmo
  const laps = mine.slice(0, RECENT).flatMap((a) => a.lapTimes!.map((ms, i) => ({ ms, fuel: a.lapFuel?.[i] ?? 0 }))).filter((l) => l.ms <= best * 1.07)
  if (!laps.length) return { vehicleId, best, pace: best, swing: 0 }
  const pace = middle(laps.map((l) => l.ms)), burnt = laps.map((l) => l.fuel).filter((n) => n > 0)
  return { vehicleId, best, pace, swing: middle(laps.map((l) => Math.abs(l.ms - pace))), litres: burnt.length ? middle(burnt) : undefined }
}

/** Una carrera de `minutes` a tu ritmo: se acaba la vuelta empezada, y la gasolina lleva una de margen. */
export function forRace({ pace, litres }: Pick<Briefing, 'pace' | 'litres'>, minutes: number): { laps: number; litres?: number } {
  const laps = Math.ceil((minutes * 60_000) / pace)
  return { laps, litres: litres && Math.ceil((laps + 1) * litres) }
}
