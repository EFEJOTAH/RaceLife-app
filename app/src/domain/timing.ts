import type { Activity } from './types'

/** Código de color del cronometraje de la F1: morado = el mejor de todos, verde = tu mejor, amarillo = más lento. */
export type TimingClass = 'purple' | 'green' | 'yellow'

export function timingClass(ms: number, vehicleBestMs: number, overallBestMs: number): TimingClass {
  if (ms <= overallBestMs) return 'purple'
  if (ms <= vehicleBestMs) return 'green'
  return 'yellow'
}

/** Mejor tiempo (ms) de las actividades que cumplan `filter`, o undefined si ninguna tiene tiempos. */
function bestMs(acts: Activity[], filter: (a: Activity) => boolean): number | undefined {
  let best: number | undefined
  for (const a of acts) {
    if (!filter(a) || !a.lapTimes?.length) continue
    const m = Math.min(...a.lapTimes)
    if (best === undefined || m < best) best = m
  }
  return best
}

/**
 * Color del mejor tiempo de una actividad: se compara con el mejor de ese vehículo y con el mejor de todos en el mismo circuito.
 * Sin circuito o sin tiempos devuelve undefined.
 */
export function activityTiming(a: Activity, all: Activity[]): { ms: number; cls: TimingClass } | undefined {
  if (!a.lapTimes?.length || !a.circuitId) return undefined
  const ms = Math.min(...a.lapTimes)
  const overall = bestMs(all, (x) => x.circuitId === a.circuitId) ?? ms
  const mine = bestMs(all, (x) => x.circuitId === a.circuitId && x.vehicleId === a.vehicleId) ?? ms
  return { ms, cls: timingClass(ms, mine, overall) }
}
