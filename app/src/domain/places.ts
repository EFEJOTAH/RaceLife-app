// Qué localizaciones se enseñan y en qué orden.
import { matchesName } from './search'
import { byUse } from './stats'
import type { Activity, Circuit, CircuitKind } from './types'

export const PLACE_SORTS = { name: 'Nombre', sessions: 'Más rodados', recent: 'Último rodado', length: 'Longitud' }
export type PlaceSort = keyof typeof PLACE_SORTS

interface Query {
  kind?: CircuitKind
  sim?: string
  text?: string
  sort?: PlaceSort
}

/** Los circuitos donde has marcado tiempos, el último primero. */
export const lastDriven = (acts: Activity[]): string[] => [...new Set(acts
  .filter((a) => a.circuitId && a.lapTimes?.length)
  .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt)
  .map((a) => a.circuitId!))]

export function shownPlaces(circuits: Circuit[], activities: Activity[], { kind, sim, text = '', sort = 'name' }: Query): Circuit[] {
  const none = { km: 0, count: 0 }, used = new Map<string, typeof none>()
  const last = new Map<string, string>()
  for (const a of activities) {
    if (!a.circuitId) continue
    const u = used.get(a.circuitId) ?? none
    used.set(a.circuitId, { km: u.km + (a.distanceKm ?? 0), count: u.count + 1 })
    if (a.date > (last.get(a.circuitId) ?? '')) last.set(a.circuitId, a.date)
  }
  const by: Record<PlaceSort, (a: Circuit, b: Circuit) => number> = {
    name: () => 0,
    sessions: (a, b) => byUse(used.get(a.id) ?? none, used.get(b.id) ?? none),
    recent: (a, b) => (last.get(b.id) ?? '').localeCompare(last.get(a.id) ?? ''),
    length: (a, b) => (b.lengthKm ?? 0) - (a.lengthKm ?? 0),
  }
  return circuits
    .filter((c) => (!kind || c.kind === kind) && (!sim || c.sim === sim) && matchesName(c.name, text))
    .sort((a, b) => by[sort](a, b) || a.name.localeCompare(b.name, 'es'))
}
