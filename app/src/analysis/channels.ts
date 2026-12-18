import type { LapProfile } from './profile'

const G = 9.81
const clamp = (n: number) => Math.max(-5, Math.min(5, n))

/**
 * Fuerzas G calculadas de la trazada y la velocidad (los juegos no las mandan por igual): lateral = velocidad × giro de la trayectoria,
 * longitudinal = cambio de velocidad. La ventana de ±`k` puntos (20 m a cada lado con pasos de 5 m) quita el ruido de las muestras.
 */
// el GPS del móvil da un punto cada 20-40 m: sus vueltas necesitan una ventana más ancha para no salir en dientes de sierra
export function gForces(p: LapProfile, k = p.origin ? 10 : 4): { lat: number[]; lon: number[] } {
  const n = p.speed.length
  const at = (i: number) => Math.max(0, Math.min(n - 1, i))
  const heading = (i: number) => Math.atan2(p.z[at(i + 1)] - p.z[at(i - 1)], p.x[at(i + 1)] - p.x[at(i - 1)])
  const lat: number[] = []
  const lon: number[] = []
  for (let i = 0; i < n; i++) {
    const a = at(i - k)
    const b = at(i + k)
    const dt = (p.t[b] - p.t[a]) / 1000
    if (dt <= 0) {
      lat.push(0)
      lon.push(0)
      continue
    }
    const turn = heading(b) - heading(a)
    const wrapped = Math.atan2(Math.sin(turn), Math.cos(turn)) // de −180° a 180°: pasar por el oeste no es dar una vuelta
    lat.push(clamp(((p.speed[i] / 3.6) * (wrapped / dt)) / G))
    lon.push(clamp((p.speed[b] - p.speed[a]) / 3.6 / dt / G))
  }
  return { lat, lon }
}

/** Mínimo, máximo y media de un tramo [desde, hasta] de un canal. */
export function rangeStats(values: number[], from: number, to: number): { min: number; max: number; avg: number } {
  const part = values.slice(from, to + 1)
  if (!part.length) return { min: 0, max: 0, avg: 0 }
  return { min: Math.min(...part), max: Math.max(...part), avg: part.reduce((s, v) => s + v, 0) / part.length }
}
