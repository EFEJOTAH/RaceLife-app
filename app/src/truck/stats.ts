// Las cuentas del libro de ruta: totales, lo más repetido, premios y buscador. Sin pantalla ni base de datos.
import { matchesName } from '../domain/search'
import { addMonths, driven, type Category, type Delivery, type TruckGame, type TruckMode } from './logbook'
import { isoDay } from '../lib/format'

export interface Filter {
  /** '' = siempre, 'AAAA' = ese año, 'AAAA-MM' = ese mes. */
  period: string
  game?: TruckGame
  mode?: TruckMode
  category?: Category
}

export const inFilter = (d: Delivery, f: Filter) =>
  d.date.startsWith(f.period) && (!f.game || d.game === f.game) && (!f.mode || d.mode === f.mode) && (!f.category || d.category === f.category)

/** Las canceladas y las inválidas salen en el libro pero no suman. */
export const counts = (d: Delivery) => d.status === 'entregado' && d.category !== 'invalida'
const sum = (list: Delivery[], f: (d: Delivery) => number) => list.reduce((a, d) => a + f(d), 0)
const max = (list: Delivery[], f: (d: Delivery) => number) => list.reduce((a, d) => Math.max(a, f(d)), 0)

export function totals(list: Delivery[]) {
  const ok = list.filter(counts)
  const km = sum(ok, driven)
  const fuelL = sum(ok, (d) => d.fuelL)
  // el consumo solo con entregas en las que se vio gastar combustible
  const fuelKm = sum(ok.filter((d) => d.fuelL > 0), driven)
  const minutes = sum(ok, (d) => d.minutes)
  const timed = ok.filter((d) => d.avgKmh)
  const timedMinutes = sum(timed, (d) => d.minutes)
  return {
    count: ok.filter((d) => !d.free).length,
    cancelled: list.filter((d) => d.status === 'cancelado').length,
    invalid: list.filter((d) => d.category === 'invalida').length,
    km,
    tonnes: sum(ok, (d) => d.massKg) / 1000,
    euros: sum(ok.filter((d) => d.game === 'ETS2'), (d) => d.income),
    dollars: sum(ok.filter((d) => d.game === 'ATS'), (d) => d.income),
    xp: sum(ok, (d) => d.xp),
    fuelL,
    l100: fuelKm ? (fuelL / fuelKm) * 100 : 0,
    // la media por entrega no cuenta la conducción libre
    avgKm: ok.some((d) => !d.free) ? sum(ok.filter((d) => !d.free), driven) / ok.filter((d) => !d.free).length : 0,
    avgKmh: timedMinutes ? sum(timed, (d) => d.avgKmh! * d.minutes) / timedMinutes : 0,
    topKmh: max(ok, (d) => d.topKmh),
    fines: sum(list, (d) => d.fines),
    fineCount: sum(list, (d) => d.fineCount),
    tolls: sum(list, (d) => d.tolls),
    hours: minutes / 60,
  }
}

/** Lo más repetido (rutas, cargas, ciudades, camiones), por número de entregas y luego kilómetros. */
export function top(list: Delivery[], key: (d: Delivery) => string, n = 5) {
  const by = new Map<string, { name: string; count: number; km: number }>()
  for (const d of list.filter((x) => counts(x) && !x.free)) {
    const name = key(d)
    if (!name) continue
    const row = by.get(name) ?? { name, count: 0, km: 0 }
    row.count++
    row.km += driven(d)
    by.set(name, row)
  }
  return [...by.values()].sort((a, b) => b.count - a.count || b.km - a.km).slice(0, n)
}

const byDate = (list: Delivery[], len: number) => {
  const by = new Map<string, { key: string; count: number; km: number }>()
  for (const d of list.filter(counts)) {
    const key = d.date.slice(0, len)
    const row = by.get(key) ?? { key, count: 0, km: 0 }
    if (!d.free) row.count++
    row.km += driven(d)
    by.set(key, row)
  }
  return by
}

/** Los meses con entregas, el último primero. */
export const months = (list: Delivery[]) => [...byDate(list, 7).values()].sort((a, b) => b.key.localeCompare(a.key))

/** Los últimos 12 meses hasta `month`, con los vacíos a cero, para la gráfica. */
export function lastMonths(list: Delivery[], month: string, n = 12) {
  const by = byDate(list, 7)
  return Array.from({ length: n }, (_, i) => addMonths(month, i - n + 1)).map((key) => by.get(key) ?? { key, count: 0, km: 0 })
}

/** Cada día del mes, para la gráfica del libro. */
export function monthDays(list: Delivery[], month: string) {
  const by = byDate(list, 10)
  const days = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate()
  return Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`).map((key) => by.get(key) ?? { key, count: 0, km: 0 })
}

const KM_GOALS = [1000, 5000, 10000, 25000, 50000, 100000, 250000, 500000, 1000000]
const COUNT_GOALS = [1, 10, 50, 100, 250, 500, 1000]

/** Premios por hitos: kilómetros y entregas acumulados. */
export function awards(km: number, count: number) {
  const make = (goals: number[], have: number, unit: string) =>
    goals.map((g) => ({ label: `${g.toLocaleString('es-ES')} ${g === 1 ? unit.replace(/s$/, '') : unit}`, done: have >= g, pct: Math.min(100, (have / g) * 100) }))
  return [...make(KM_GOALS, km, 'km'), ...make(COUNT_GOALS, count, 'entregas')]
}

/** Ciudades por las que has cargado o entregado, con su sitio en el mapa de ese juego. */
export function cities(list: Delivery[], game: TruckGame) {
  const by = new Map<string, { name: string; x: number; z: number }>()
  for (const d of list) {
    if (d.game !== game || d.mode === 'bus' || d.route.length < 2) continue
    const ends = [[d.from, d.route[0]], [d.to, d.route[d.route.length - 1]]] as const
    for (const [name, [x, z]] of ends) if (name && !by.has(name) && (d.status === 'entregado' || name === d.from)) by.set(name, { name, x, z })
  }
  return [...by.values()]
}

export const addDays = (day: string, n: number) => isoDay(new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8)) + n, 12).getTime())

// ── Buscador ────────────────────────────────────────

export interface Query {
  /** AAAA-MM-DD, ambos incluidos. */
  since?: string
  until?: string
  game?: TruckGame
  mode?: TruckMode
  category?: Category
  status?: Delivery['status']
  /** Palabras sueltas: ciudad, empresa, carga, camión, matrícula o nota. */
  text?: string
}

export const search = (list: Delivery[], q: Query) =>
  list.filter(
    (d) =>
      (!q.since || d.date >= q.since) && (!q.until || d.date <= q.until) && (!q.game || d.game === q.game) && (!q.mode || d.mode === q.mode) &&
      (!q.category || d.category === q.category) && (!q.status || d.status === q.status) &&
      matchesName([d.from, d.to, d.fromCompany, d.toCompany, d.cargo, d.truck, d.plate, d.note].join(' '), q.text ?? ''),
  )
