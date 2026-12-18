/** Tu gira: XP, nivel, licencia y cifras. Todo se calcula de las actividades guardadas; no se guarda nada aparte. */
import { topSpeedKmh } from './speed'
import { totals } from './stats'
import type { Activity, LapTrace } from './types'

const LICENCES = [
  [0, 'Novato'],
  [50, 'Aficionado'],
  [200, 'Piloto'],
  [500, 'Semiprofesional'],
  [1000, 'Profesional'],
  [3000, 'Leyenda'],
] as const

/** Lo más destacado para la tarjeta de piloto: mejor vuelta, velocidad máxima y el circuito al que más vuelves. */
export function highlights(activities: Activity[], traces: readonly LapTrace[] = []) {
  let best: { ms: number; circuitId?: string } | undefined
  const visits = new Map<string, number>()
  for (const a of activities) {
    if (a.circuitId) visits.set(a.circuitId, (visits.get(a.circuitId) ?? 0) + 1)
    for (const ms of a.lapTimes ?? []) if (!best || ms < best.ms) best = { ms, circuitId: a.circuitId }
  }
  const top = Math.max(0, ...[...new Set(activities.map((a) => a.vehicleId))].map((id) => topSpeedKmh(id, activities, traces) ?? 0))
  return { best, topKmh: top || undefined, favouriteId: [...visits].sort((x, y) => y[1] - x[1])[0]?.[0] }
}

export function career(activities: Activity[]) {
  const km = totals(activities).km
  const min = activities.reduce((s, a) => s + (a.durationMin ?? 0), 0)
  const laps = activities.reduce((s, a) => s + (a.lapTimes?.length ?? 0), 0)
  const circuits = new Set(activities.flatMap((a) => (a.circuitId ? [a.circuitId] : []))).size
  const parts = { km: Math.round(km * 10), min: Math.round(min * 5), laps: laps * 50 }
  const xp = parts.km + parts.min + parts.laps
  // cada nivel cuesta 500 XP más que el anterior: 0, 500, 1500, 3000, 5000…
  const level = Math.floor((1 + Math.sqrt(1 + (4 * xp) / 250)) / 2)
  return {
    xp,
    parts,
    level,
    toNext: 250 * level * (level + 1) - xp,
    /** Parte ya hecha del nivel actual, de 0 a 1. */
    progress: (xp - 250 * level * (level - 1)) / (500 * level),
    licence: LICENCES.reduce<string>((n, [from, name]) => (km >= from ? name : n), LICENCES[0][1]),
    stats: { km, min, laps, circuits },
  }
}
