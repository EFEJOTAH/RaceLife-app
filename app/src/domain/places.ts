// Qué localizaciones se enseñan y en qué orden.
import { matchesName } from './search'
import type { Activity, Circuit, CircuitKind } from './types'

export const PLACE_SORTS = { name: 'Nombre', sessions: 'Más rodados', recent: 'Último rodado', length: 'Longitud' }
export type PlaceSort = keyof typeof PLACE_SORTS

interface Query {
  kind?: CircuitKind
  sim?: string
  text?: string
  sort?: PlaceSort
}

export function shownPlaces(circuits: Circuit[], activities: Activity[], { kind, sim, text = '', sort = 'name' }: Query): Circuit[] {
  const sessions = new Map<string, number>()
  const last = new Map<string, string>()
  for (const a of activities) {
    if (!a.circuitId) continue
    sessions.set(a.circuitId, (sessions.get(a.circuitId) ?? 0) + 1)
    if (a.date > (last.get(a.circuitId) ?? '')) last.set(a.circuitId, a.date)
  }
  const by: Record<PlaceSort, (a: Circuit, b: Circuit) => number> = {
    name: () => 0,
    sessions: (a, b) => (sessions.get(b.id) ?? 0) - (sessions.get(a.id) ?? 0),
    recent: (a, b) => (last.get(b.id) ?? '').localeCompare(last.get(a.id) ?? ''),
    length: (a, b) => (b.lengthKm ?? 0) - (a.lengthKm ?? 0),
  }
  return circuits
    .filter((c) => (!kind || c.kind === kind) && (!sim || c.sim === sim) && matchesName(c.name, text))
    .sort((a, b) => by[sort](a, b) || a.name.localeCompare(b.name, 'es'))
}
