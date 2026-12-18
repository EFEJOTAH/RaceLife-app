import type { Activity } from './types'

export interface LapRow {
  lap: number
  ms: number
  /** Tiempo de cada sector de esta vuelta (vacío si el juego no los da). */
  sectors: number[]
  /** Diferencia con la mejor vuelta de la sesión (0 en la mejor). */
  deltaMs: number
  best: boolean
  /** Por sector: ¿es el mejor de la sesión? (se pinta en morado) */
  bestSector: boolean[]
}

export interface SessionStats {
  laps: number
  bestMs?: number
  avgMs?: number
  /** Vuelta óptima: la suma del mejor tiempo de cada sector entre todas las vueltas. Solo con sectores en todas ellas. */
  optimalMs?: number
  /** Tiempo al volante: el de la actividad si lo tiene y, si no, la suma de las vueltas. */
  driveMs: number
}

const sumLaps = (t: number[]) => t.reduce((s, x) => s + x, 0)

/** Mejor tiempo de cada sector, o undefined si no todas las vueltas tienen el mismo número de sectores (≥ 1). */
function bestSectors(sectors: number[][]): number[] | undefined {
  const n = sectors[0]?.length ?? 0
  if (n === 0 || !sectors.every((s) => s.length === n)) return undefined
  return Array.from({ length: n }, (_, i) => Math.min(...sectors.map((s) => s[i])))
}

/** Las vueltas de una sesión como filas de tabla, de la más rápida a la más lenta: tiempo, sectores, diferencia con la mejor y qué es lo mejor. */
export function sessionRows(a: Activity): LapRow[] {
  const times = a.lapTimes ?? []
  if (times.length === 0) return []
  const best = Math.min(...times)
  const sectors = times.map((_, i) => a.sectors?.[i] ?? [])
  const bests = bestSectors(sectors)
  return times.map((ms, i) => ({
    lap: i + 1,
    ms,
    sectors: sectors[i],
    deltaMs: ms - best,
    best: ms === best,
    bestSector: sectors[i].map((s, k) => !!bests && s === bests[k]),
  })).sort((x, y) => x.ms - y.ms || x.lap - y.lap)
}

export function sessionStats(a: Activity): SessionStats {
  const times = a.lapTimes ?? []
  const driveMs = a.durationMin !== undefined ? Math.round(a.durationMin * 60000) : sumLaps(times)
  if (times.length === 0) return { laps: 0, driveMs }
  const bests = bestSectors(times.map((_, i) => a.sectors?.[i] ?? []))
  return {
    laps: times.length,
    bestMs: Math.min(...times),
    avgMs: Math.round(sumLaps(times) / times.length),
    ...(bests ? { optimalMs: sumLaps(bests) } : {}),
    driveMs,
  }
}
