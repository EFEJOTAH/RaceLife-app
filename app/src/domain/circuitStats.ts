import type { Activity, Vehicle, VehicleType } from './types'

/** Tiempos en milisegundos. Sin vueltas solo existe `laps: 0`: nunca NaN. */
export interface LapSummary {
  laps: number
  best?: number
  average?: number
}

export interface LapRow {
  activityId: string
  date: string
  vehicleId: string
  type: VehicleType
  /** Desde 1, dentro de su actividad. */
  lap: number
  timeMs: number
  /** Verdadero si iguala el mejor tiempo de SU tipo (real o virtual). */
  best: boolean
}

export interface CircuitReport {
  real: LapSummary
  virtual: LapSummary
  rows: LapRow[]
  progress: Record<VehicleType, Array<{ date: string; activityId: string; bestMs: number }>>
}

function summarize(times: number[]): LapSummary {
  if (times.length === 0) return { laps: 0 }
  const sum = times.reduce((a, b) => a + b, 0)
  return { laps: times.length, best: Math.min(...times), average: Math.round(sum / times.length) }
}

/** Récord, media y tabla de vueltas de un circuito. Real y virtual van siempre por separado. */
export function circuitReport(circuitId: string, acts: Activity[], vehicles: Vehicle[]): CircuitReport {
  const typeOf = new Map(vehicles.map((v) => [v.id, v.type]))
  const mine = acts.filter((a) => a.circuitId === circuitId && a.lapTimes?.length && typeOf.has(a.vehicleId))

  const times: Record<VehicleType, number[]> = { real: [], virtual: [] }
  const rows: LapRow[] = []
  const updated = new Map<string, number>()
  const progress: CircuitReport['progress'] = { real: [], virtual: [] }

  for (const a of mine) {
    const type = typeOf.get(a.vehicleId)!
    updated.set(a.id, a.updatedAt)
    a.lapTimes!.forEach((timeMs, i) => {
      times[type].push(timeMs)
      rows.push({ activityId: a.id, date: a.date, vehicleId: a.vehicleId, type, lap: i + 1, timeMs, best: false })
    })
    progress[type].push({ date: a.date, activityId: a.id, bestMs: Math.min(...a.lapTimes!) })
  }

  const real = summarize(times.real)
  const virtual = summarize(times.virtual)
  const bestOf: Record<VehicleType, number | undefined> = { real: real.best, virtual: virtual.best }
  for (const row of rows) row.best = row.timeMs === bestOf[row.type]

  // la mejor vuelta arriba; a igual tiempo, la más reciente
  rows.sort(
    (x, y) =>
      x.timeMs - y.timeMs ||
      y.date.localeCompare(x.date) ||
      (updated.get(y.activityId)! - updated.get(x.activityId)!) ||
      x.lap - y.lap,
  )
  for (const type of ['real', 'virtual'] as const) {
    progress[type].sort((x, y) => x.date.localeCompare(y.date) || (updated.get(x.activityId)! - updated.get(y.activityId)!))
  }

  return { real, virtual, rows, progress }
}
