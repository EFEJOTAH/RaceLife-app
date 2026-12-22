// El interruptor Real / Virtual: qué secciones y qué datos se ven en cada modo.
import type { Activity, Circuit, Vehicle, VehicleType } from './types'

/** Las secciones y herramientas que solo tienen sentido en un modo; las que no salen aquí están en los dos. */
const ONLY: Record<string, VehicleType> = { crono: 'real', sesion: 'virtual', directo: 'virtual', camiones: 'virtual', mods: 'virtual', combustible: 'virtual', tramos: 'virtual' }

export const sectionInMode = (route: string, mode: VehicleType) => (ONLY[route] ?? mode) === mode

/** Los coches del modo, sus actividades y las localizaciones que le tocan. */
export function byMode(mode: VehicleType, vehicles: Vehicle[], activities: Activity[], circuits: Circuit[]) {
  const mine = vehicles.filter((v) => v.type === mode)
  const ids = new Set(mine.map((v) => v.id))
  const acts = activities.filter((a) => ids.has(a.vehicleId))
  const here = new Set(acts.map((a) => a.circuitId))
  const touched = new Set(activities.map((a) => a.circuitId))
  // una localización sin simulador y sin estrenar todavía no es de ninguno: sale en los dos
  const places = circuits.filter((c) => here.has(c.id) || (mode === 'virtual' && !!c.sim) || (!c.sim && !touched.has(c.id)))
  return { vehicles: mine, activities: acts, circuits: places }
}
