import type { Activity, LapTrace } from './types'

/**
 * Velocidad máxima (km/h) que ha alcanzado un coche: la mayor guardada en sus actividades y, para las vueltas
 * anteriores a que se guardara, la de los datos de conducción de cada vuelta. undefined si no hay ningún dato.
 */
export function topSpeedKmh(vehicleId: string, acts: readonly Activity[], traces: readonly LapTrace[] = []): number | undefined {
  let top = 0
  for (const a of acts) if (a.vehicleId === vehicleId && a.maxKmh && a.maxKmh > top) top = a.maxKmh
  for (const t of traces) if (t.vehicleId === vehicleId) for (const v of t.profile.speed) if (v > top) top = v
  return top > 0 ? Math.round(top) : undefined
}
