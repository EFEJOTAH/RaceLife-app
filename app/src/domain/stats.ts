import { stagesIn } from './stages'
import { categoryKey } from './taxonomy'
import type { Activity, ActivityKind, Vehicle } from './types'

export interface Filters {
  from?: string
  to?: string
  vehicleId?: string
  /** Nombre de la categoría (la escrita o la antigua, da igual). */
  category?: string
  kind?: ActivityKind
}

export interface Totals {
  count: number
  km: number
  hours: number
  laps: number
  /** Etapas completadas (pasadas por tramos). */
  stages: number
  missingDistance: number
  missingDuration: number
}

export type Bucket = 'day' | 'week' | 'month' | 'year'

export function filterActivities(acts: Activity[], vehicles: Vehicle[], f: Filters): Activity[] {
  const category = new Map(vehicles.map((v) => [v.id, v.category]))
  return acts.filter(
    (a) =>
      (!f.from || a.date >= f.from) &&
      (!f.to || a.date <= f.to) &&
      (!f.vehicleId || a.vehicleId === f.vehicleId) &&
      (!f.kind || a.kind === f.kind) &&
      (!f.category || categoryKey(category.get(a.vehicleId)) === categoryKey(f.category)),
  )
}

/** Con `stageIds` (los circuitos que son tramos), lo hecho en un tramo cuenta como etapas completadas y no como vueltas. */
export function totals(acts: Activity[], stageIds?: ReadonlySet<string>): Totals {
  const t: Totals = { count: acts.length, km: 0, hours: 0, laps: 0, stages: 0, missingDistance: 0, missingDuration: 0 }
  let minutes = 0
  for (const a of acts) {
    if (a.distanceKm === undefined) t.missingDistance++
    else t.km += a.distanceKm
    if (a.durationMin === undefined) t.missingDuration++
    else minutes += a.durationMin
    if (stageIds && a.circuitId && stageIds.has(a.circuitId)) t.stages += stagesIn(a)
    else t.laps += a.laps ?? 0
  }
  t.hours = minutes / 60
  return t
}

/** Texto breve sobre las actividades que no entran en los totales por falta de datos; undefined si no falta nada. */
export function missingNote(t: Totals): string | undefined {
  const parts = []
  if (t.missingDistance > 0) parts.push(`${t.missingDistance} sin distancia`)
  if (t.missingDuration > 0) parts.push(`${t.missingDuration} sin duración`)
  return parts.length ? parts.join(' · ') : undefined
}

export function splitByVehicleType(acts: Activity[], vehicles: Vehicle[], stageIds?: ReadonlySet<string>): { real: Totals; virtual: Totals } {
  const type = new Map(vehicles.map((v) => [v.id, v.type]))
  return {
    real: totals(acts.filter((a) => type.get(a.vehicleId) === 'real'), stageIds),
    virtual: totals(acts.filter((a) => type.get(a.vehicleId) === 'virtual'), stageIds),
  }
}

export function byVehicle(acts: Activity[], vehicles: Vehicle[], stageIds?: ReadonlySet<string>): Array<{ vehicleId: string } & Totals> {
  return vehicles
    .map((v) => ({ vehicleId: v.id, ...totals(acts.filter((a) => a.vehicleId === v.id), stageIds) }))
    .filter((r) => r.count > 0)
    .sort((x, y) => y.km - x.km)
}

const pad = (n: number) => String(n).padStart(2, '0')

export function bucketKey(date: string, b: Bucket): string {
  const [y, m, d] = date.split('-').map(Number)
  if (b === 'year') return String(y)
  if (b === 'month') return `${y}-${pad(m)}`
  if (b === 'day') return date
  const dt = new Date(Date.UTC(y, m - 1, d))
  dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7)) // retrocede hasta el lunes
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`
}

export function series(
  acts: Activity[],
  b: Bucket,
): Array<{ key: string; km: number; hours: number; count: number }> {
  const groups = new Map<string, Activity[]>()
  for (const a of acts) {
    const k = bucketKey(a.date, b)
    groups.set(k, [...(groups.get(k) ?? []), a])
  }
  return [...groups.entries()]
    .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))
    .map(([key, list]) => {
      const t = totals(list)
      return { key, km: t.km, hours: t.hours, count: t.count }
    })
}

/** El vehículo con más actividades (a igualdad, más kilómetros; luego el primero del garaje). Ignora actividades de vehículos borrados. */
export function mostUsedVehicle(
  acts: Activity[],
  vehicles: Vehicle[],
): { vehicle: Vehicle; count: number; km: number } | undefined {
  let best: { vehicle: Vehicle; count: number; km: number } | undefined
  for (const vehicle of vehicles) {
    const mine = acts.filter((a) => a.vehicleId === vehicle.id)
    if (mine.length === 0) continue
    const km = totals(mine).km
    if (!best || mine.length > best.count || (mine.length === best.count && km > best.km)) {
      best = { vehicle, count: mine.length, km }
    }
  }
  return best
}

/** Las marcas más usadas: las que suman más actividades (a igualdad, más kilómetros). «Seat» y «SEAT» son la misma marca. */
export function byMake(acts: Activity[], vehicles: Vehicle[]): Array<{ make: string; count: number; km: number }> {
  const key = (m: string) => m.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '')
  const makeOf = new Map(vehicles.map((v) => [v.id, v.make.trim()]))
  const groups = new Map<string, { make: string; count: number; km: number }>()
  for (const a of acts) {
    const make = makeOf.get(a.vehicleId)
    if (!make) continue // actividad de un vehículo borrado
    const g = groups.get(key(make)) ?? { make, count: 0, km: 0 }
    g.count += 1
    g.km += a.distanceKm ?? 0
    groups.set(key(make), g)
  }
  return [...groups.values()].sort((x, y) => y.count - x.count || y.km - x.km || x.make.localeCompare(y.make, 'es'))
}

/** Los últimos `months` meses (el actual incluido), con ceros donde no hay actividad, del más antiguo al más reciente. */
export function monthlySeries(
  acts: Activity[],
  months: number,
  now: Date,
): Array<{ key: string; km: number; hours: number; count: number }> {
  const keys: string[] = []
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    keys.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`)
  }
  const real = new Map(series(acts, 'month').map((s) => [s.key, s]))
  return keys.map((key) => real.get(key) ?? { key, km: 0, hours: 0, count: 0 })
}
