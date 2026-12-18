import { fmtLapTime } from './lapTime'
import { categoryKey } from './taxonomy'
import type { Activity, Circuit, Vehicle, VehicleType } from './types'

export interface BoardEntry {
  pos: number
  vehicleId: string
  bestMs: number
  /** Diferencia con el primero, en ms (0 para el primero). */
  gapMs: number
  /** Fecha de la actividad en la que se hizo el mejor tiempo. */
  date: string
  /** Vueltas con tiempo de ese vehículo en este tablero. */
  laps: number
}

export interface Board {
  key: string
  label: string
  type: VehicleType
  entries: BoardEntry[]
}

const NO_SIM = 'Sin simulador'

/**
 * Clasificación de un circuito: un tablero «Real» para los vehículos reales y uno por simulador para los virtuales
 * (el de la actividad, o el del circuito si la actividad no lo dice). En cada uno, el mejor tiempo de cada vehículo.
 * Real y simuladores nunca se mezclan.
 */
export function leaderboards(circuit: Circuit, acts: Activity[], vehicles: Vehicle[], top = 10): Board[] {
  const typeOf = new Map(vehicles.map((v) => [v.id, v.type]))
  type Acc = { label: string; type: VehicleType; byVehicle: Map<string, { bestMs: number; date: string; laps: number }> }
  const boards = new Map<string, Acc>()

  for (const a of acts) {
    const type = typeOf.get(a.vehicleId)
    if (a.circuitId !== circuit.id || !a.lapTimes?.length || !type) continue
    const label = type === 'real' ? 'Real' : a.simulator?.trim() || circuit.sim?.trim() || NO_SIM
    const key = type === 'real' ? 'real' : `sim:${categoryKey(label)}`
    const board = boards.get(key) ?? { label, type, byVehicle: new Map() }
    boards.set(key, board)

    const best = Math.min(...a.lapTimes)
    const mine = board.byVehicle.get(a.vehicleId)
    if (!mine) board.byVehicle.set(a.vehicleId, { bestMs: best, date: a.date, laps: a.lapTimes.length })
    else {
      mine.laps += a.lapTimes.length
      if (best < mine.bestMs || (best === mine.bestMs && a.date < mine.date)) {
        mine.bestMs = best
        mine.date = a.date
      }
    }
  }

  return [...boards.entries()]
    .sort(([ka, a], [kb, b]) => (ka === 'real' ? -1 : kb === 'real' ? 1 : a.label.localeCompare(b.label, 'es')))
    .map(([key, b]) => {
      const sorted = [...b.byVehicle.entries()]
        .map(([vehicleId, v]) => ({ vehicleId, ...v }))
        .sort((x, y) => x.bestMs - y.bestMs || x.date.localeCompare(y.date) || x.vehicleId.localeCompare(y.vehicleId))
        .slice(0, top)
      const first = sorted[0]?.bestMs ?? 0
      return {
        key,
        label: b.label,
        type: b.type,
        entries: sorted.map((e, i) => ({ pos: i + 1, vehicleId: e.vehicleId, bestMs: e.bestMs, gapMs: e.bestMs - first, date: e.date, laps: e.laps })),
      }
    })
}

/** Diferencia con el primero: «—» para el primero, «+0.532» o «+1:01.234» para los demás. */
export function fmtGap(ms: number): string {
  if (ms <= 0) return '—'
  return ms < 60_000 ? `+${(ms / 1000).toFixed(3)}` : `+${fmtLapTime(ms)}`
}
