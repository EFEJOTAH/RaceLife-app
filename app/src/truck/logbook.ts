// Libro de ruta del camionero (ETS2 y ATS): de lo que manda el juego a entregas y estadísticas. Sin pantalla ni base de datos.
import { matchesName } from '../domain/search'

export type TruckGame = 'ETS2' | 'ATS'
export type TruckMode = 'camion' | 'bus' | 'coche'
export type Category = 'real' | 'carrera' | 'wot' | 'invalida'
export type Point = [number, number]
export type RouteEventKind = 'fine' | 'toll' | 'ferry' | 'train' | 'refuel'
/** Algo que pasó en la ruta, con su sitio en el mapa. */
export type RouteEvent = [number, number, RouteEventKind]

export const CATEGORY_LABEL: Record<Category, string> = { real: 'Real', carrera: 'Carrera', wot: 'World of Trucks', invalida: 'Inválida' }
export const MODE_LABEL: Record<TruckMode, string> = { camion: 'Camión', bus: 'Autobús', coche: 'Coche' }
export const EVENT_LABEL: Record<RouteEventKind, string> = { fine: 'Multa', toll: 'Peaje', ferry: 'Ferry', train: 'Tren', refuel: 'Repostaje' }
export const LIMIT_RACE = 180

/** Velocidad máxima (km/h) para que una entrega cuente como «real»; hasta 180 es «carrera» y por encima no cuenta. */
export function realLimit(game: TruckGame, mode: TruckMode = 'camion'): number {
  if (game === 'ATS') return mode === 'coche' ? 140 : 130
  return mode === 'bus' ? 110 : 100
}

export interface JobInfo {
  mode: TruckMode
  from: string
  fromCompany: string
  to: string
  toCompany: string
  cargo: string
  /** Id de la carga en el juego (excavator), para pintar su modelo. */
  cargoId?: string
  massKg: number
  plannedKm: number
  income: number
  market: string
  /** false mientras vas de camino a por la mercancía. */
  loaded?: boolean
  /** Paradas del autobús, en orden. */
  stops?: string[]
}

/** Lo que manda truck.ps1 unas 5 veces por segundo. */
export interface TruckSample {
  type: 'truck'
  game: TruckGame
  paused: boolean
  kmh: number
  /** Límite de la vía, 0 si el juego no lo sabe. */
  limit: number
  odo: number
  fuel: number
  x: number
  z: number
  brand: string
  model: string
  plate: string
  /** Lo que diga el plugin del remolque enganchado (tipo, nombre, id); vacío si no lo da. */
  trailer?: string
  cargoDamage: number
  truckDamage: number
  job: JobInfo | null
  /** Rumbo (0–1 vuelta completa) e indicadores del cuadro; el SDK puede no darlos. */
  heading?: number
  ind?: Indicators
}

export interface Indicators {
  rpm: number; rpmMax: number; gear: number; cruise: boolean; cruiseKmh: number; wipers: boolean
  left: boolean; right: boolean; low: boolean; high: boolean; park: boolean; beacon: boolean; handbrake: boolean; retarder: number
  hazard: boolean; reverse: boolean
  fuelMax: number; adblueMax: number; oilTemp: number; adblue: number; water: number; oil: number; range: number; battery: number; air: number
  warnAir: boolean; warnFuel: boolean; warnAdblue: boolean; warnOil: boolean; warnWater: boolean; warnBattery: boolean
  /** La navegación del propio juego: lo que falta hasta el destino. */
  navKm: number; navMin: number
}

export type TruckEvent = { type: 'truckEvent'; game: TruckGame } & (
  | { kind: 'delivered'; mode: TruckMode; revenue: number; xp: number; km: number; cargoDamage: number; autoPark: boolean; autoLoad: boolean }
  | { kind: 'cancelled'; mode: TruckMode; penalty: number }
  | { kind: 'fine'; amount: number; offence: string }
  | { kind: 'toll' | 'ferry' | 'train' | 'refuel'; amount: number }
)

/** El encargo en marcha, con lo que se va acumulando mientras conduces. */
export interface Job {
  key: string
  game: TruckGame
  info: JobInfo
  startedAt: number
  activeMs: number
  lastAt: number
  lastOdo?: number
  lastFuel?: number
  km: number
  topKmh: number
  fuelL: number
  fines: number
  fineCount: number
  tolls: number
  ferries: number
  refuelL: number
  cargoDamage: number
  truckDamage: number
  brand: string
  model: string
  plate: string
  route: Point[]
  /** Metros entre puntos de la ruta; se duplica cuando la ruta se hace muy larga. */
  step: number
  events?: RouteEvent[]
  /** Veces que te has pasado del límite de la vía. */
  speeding?: number
  over?: boolean
  /** Velocímetro por tiempo, para la velocidad media. */
  kmhMs?: number
}

export interface Delivery {
  id: string
  updatedAt: number
  game: TruckGame
  mode: TruckMode
  status: 'entregado' | 'cancelado'
  category: Category
  startedAt: number
  endedAt: number
  /** AAAA-MM-DD, hora local. */
  date: string
  minutes: number
  km: number
  plannedKm: number
  cargo: string
  massKg: number
  from: string
  fromCompany: string
  to: string
  toCompany: string
  market: string
  truck: string
  plate: string
  income: number
  xp: number
  penalty: number
  cargoDamage: number
  truckDamage: number
  topKmh: number
  fuelL: number
  fines: number
  fineCount: number
  tolls: number
  ferries: number
  refuelL: number
  autoPark: boolean
  autoLoad: boolean
  route: Point[]
  note: string
  events?: RouteEvent[]
  speeding?: number
  stops?: string[]
  /** Media del velocímetro. No sale de km/tiempo: el mapa del juego va comprimido y daría cifras absurdas. */
  avgKmh?: number
  /** Conducción sin encargo (sin remolque o sin trabajo): una fila por día y juego que se va sumando. */
  free?: boolean
}

export function category(game: TruckGame, topKmh: number, market: string, mode: TruckMode = 'camion'): Category {
  if (topKmh > LIMIT_RACE) return 'invalida'
  if (/external/i.test(market)) return 'wot'
  return topKmh > realLimit(game, mode) ? 'carrera' : 'real'
}

/** Kilómetros como los cuenta el juego: lo que avanza su cuentakilómetros, igual que en ETS2. Sin ese dato (entregas antiguas) vale la distancia aceptada. */
export const driven = (d: { km: number; plannedKm: number; avgKmh?: number; minutes: number }) => (d.km > 0 ? d.km : accepted(d))

/** Suma un tramo de conducción libre a la fila del día (o la crea). `odoKm` es lo que avanzó el cuentakilómetros del juego. */
export function addFree(row: Delivery | undefined, s: TruckSample, gap: number, odoKm: number, now: number): Delivery {
  const base: Delivery = row ?? {
    id: `libre-${localDate(now)}-${s.game}`, updatedAt: now, game: s.game, mode: 'camion', status: 'entregado', category: 'real', startedAt: now, endedAt: now,
    date: localDate(now), minutes: 0, km: 0, plannedKm: 0, cargo: '', massKg: 0, from: '', fromCompany: '', to: '', toCompany: '', market: '', truck: '', plate: '',
    income: 0, xp: 0, penalty: 0, cargoDamage: 0, truckDamage: 0, topKmh: 0, fuelL: 0, fines: 0, fineCount: 0, tolls: 0, ferries: 0, refuelL: 0,
    autoPark: false, autoLoad: false, route: [], note: '', avgKmh: 0, free: true,
  }
  const ms = base.minutes * 60000 + gap
  const kmhMs = (base.avgKmh ?? 0) * base.minutes * 60000 + s.kmh * gap
  const top = Math.max(base.topKmh, s.kmh)
  return {
    ...base, updatedAt: Math.max(now, base.updatedAt + 1), endedAt: now, minutes: ms / 60000, avgKmh: ms ? kmhMs / ms : 0, km: base.km + odoKm, topKmh: top,
    // un pico por encima de 180 no tira todo el día
    category: category(s.game, Math.min(top, LIMIT_RACE), ''), truck: `${s.brand} ${s.model}`.trim() || base.truck, plate: s.plate || base.plate,
  }
}

/** Distancia que cuenta: como mucho un 25 % y 1000 km por encima de la prevista. */
export const accepted = (d: { km: number; plannedKm: number }) => (d.plannedKm > 0 ? Math.min(d.km, d.plannedKm * 1.25, d.plannedKm + 1000) : d.km)

export function infractions(d: Delivery): string[] {
  const out: string[] = []
  if (d.topKmh > LIMIT_RACE) out.push(`Pasaste de ${LIMIT_RACE} km/h: la entrega no cuenta`)
  else if (d.topKmh > realLimit(d.game, d.mode)) out.push(`Pasaste de ${realLimit(d.game, d.mode)} km/h: cuenta como carrera`)
  if (d.speeding) out.push(`Exceso de velocidad de la vía: ${d.speeding} ${d.speeding === 1 ? 'vez' : 'veces'}`)
  if (d.fineCount) out.push(`Multas: ${d.fineCount}`)
  return out
}

export const jobKey = (i: JobInfo) => [i.mode, i.cargo, i.fromCompany, i.from, i.toCompany, i.to, i.income].join('|')

const newJob = (game: TruckGame, info: JobInfo, now: number): Job => ({
  key: jobKey(info), game, info, startedAt: now, activeMs: 0, lastAt: now, km: 0, topKmh: 0, fuelL: 0, fines: 0, fineCount: 0,
  tolls: 0, ferries: 0, refuelL: 0, cargoDamage: 0, truckDamage: 0, brand: '', model: '', plate: '', route: [], step: 100,
  events: [], speeding: 0, over: false,
})

const MAX_ROUTE = 1500
const MAX_EVENTS = 200
const far = (a: Point, b: Point, m: number) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 >= m * m

export function track(job: Job | undefined, s: TruckSample, now: number): Job | undefined {
  // al entregar el juego vacía el encargo justo antes de avisar: se conserva hasta que llegue el aviso u otro encargo
  if (!s.job) return job
  const j = job && job.game === s.game && job.key === jobKey(s.job) ? { ...job } : newJob(s.game, s.job, now)
  j.info = s.job
  if (!s.paused) {
    const gap = now - j.lastAt
    if (gap > 0 && gap < 5000) {
      j.activeMs += gap
      j.kmhMs = (j.kmhMs ?? 0) + s.kmh * gap
    }
    // saltos grandes (cargar otra partida, viaje rápido) no suman
    const d = j.lastOdo === undefined ? 0 : s.odo - j.lastOdo
    if (d > 0 && d < 5) j.km += d
    const used = j.lastFuel === undefined ? 0 : j.lastFuel - s.fuel
    if (used > 0 && used < 20) j.fuelL += used
    j.topKmh = Math.max(j.topKmh, s.kmh)
    // un exceso cuenta una vez hasta que vuelves a bajar del límite
    const over = s.limit > 0 && s.kmh > s.limit + (j.over ? 0 : 5)
    if (over && !j.over) j.speeding = (j.speeding ?? 0) + 1
    j.over = over
    const last = j.route[j.route.length - 1]
    if ((s.x || s.z) && (!last || far(last, [s.x, s.z], j.step))) {
      j.route = [...j.route, [Math.round(s.x), Math.round(s.z)]]
      if (j.route.length > MAX_ROUTE) {
        j.route = j.route.filter((_, i) => i % 2 === 0)
        j.step *= 2
      }
    }
  }
  Object.assign(j, { lastAt: now, lastOdo: s.odo, lastFuel: s.fuel, cargoDamage: s.cargoDamage, truckDamage: s.truckDamage, brand: s.brand, model: s.model, plate: s.plate })
  return j
}

export const localDate = (ms: number) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const addMonths = (month: string, n: number) => localDate(new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + n, 15).getTime()).slice(0, 7)

/** Anota un aviso del juego; si es una entrega o una cancelación, devuelve la entrega cerrada. */
export function applyEvent(job: Job | undefined, e: TruckEvent, now: number, id: string): { job?: Job; delivery?: Delivery } {
  if (e.kind !== 'delivered' && e.kind !== 'cancelled') {
    if (!job) return {}
    const at = job.route[job.route.length - 1]
    const events = job.events ?? []
    const j: Job = { ...job, events: at && events.length < MAX_EVENTS ? [...events, [at[0], at[1], e.kind]] : events }
    if (e.kind === 'fine') Object.assign(j, { fines: j.fines + e.amount, fineCount: j.fineCount + 1 })
    else if (e.kind === 'refuel') j.refuelL += e.amount
    else {
      j.tolls += e.amount
      if (e.kind !== 'toll') j.ferries++
    }
    return { job: j }
  }
  if (!job || job.game !== e.game || job.info.mode !== e.mode) return { job }
  const done = e.kind === 'delivered'
  const i = job.info
  return {
    delivery: {
      id, updatedAt: now, game: job.game, mode: i.mode, status: done ? 'entregado' : 'cancelado', category: category(job.game, job.topKmh, i.market, i.mode),
      startedAt: job.startedAt, endedAt: now, date: localDate(now), minutes: job.activeMs / 60000,
      km: done && e.km > 0 ? e.km : job.km, plannedKm: i.plannedKm, cargo: i.cargo, massKg: i.massKg,
      from: i.from, fromCompany: i.fromCompany, to: i.to, toCompany: i.toCompany, market: i.market,
      truck: `${job.brand} ${job.model}`.trim(), plate: job.plate,
      income: done ? e.revenue : 0, xp: done ? e.xp : 0, penalty: done ? 0 : e.penalty,
      cargoDamage: done ? e.cargoDamage : job.cargoDamage, truckDamage: job.truckDamage, topKmh: job.topKmh, fuelL: job.fuelL,
      fines: job.fines, fineCount: job.fineCount, tolls: job.tolls, ferries: job.ferries, refuelL: job.refuelL,
      autoPark: done && e.autoPark, autoLoad: done && e.autoLoad, route: job.route, note: '',
      events: job.events ?? [], speeding: job.speeding ?? 0, avgKmh: job.activeMs ? (job.kmhMs ?? 0) / job.activeMs : 0, ...(i.stops?.length ? { stops: i.stops } : {}),
    },
  }
}

// ── Estadísticas ────────────────────────────────────────────────────────────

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

/** Tu clasificación contra ti: meses (7) o años (4) ordenados por kilómetros. */
export const best = (list: Delivery[], len: 4 | 7) => [...byDate(list, len).values()].sort((a, b) => b.km - a.km)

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

/** Récords propios: la entrega que manda en cada cosa. */
export function records(list: Delivery[]) {
  const ok = list.filter((d) => counts(d) && !d.free)
  const record = (label: string, f: (d: Delivery) => number) => {
    const d = ok.reduce<Delivery | undefined>((a, x) => (f(x) > (a ? f(a) : 0) ? x : a), undefined)
    return d ? [{ label, amount: f(d), delivery: d }] : []
  }
  return [
    ...record('Entrega más larga', driven),
    ...record('Mejor pagada', (d) => d.income),
    ...record('Carga más pesada', (d) => d.massKg),
    ...record('Más experiencia', (d) => d.xp),
    ...record('Más rápida', (d) => d.topKmh),
  ]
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

export const addDays = (day: string, n: number) => localDate(new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8)) + n, 12).getTime())

// ── Buscador y registro de actividad ────────────────────────────────────────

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

export interface Activity {
  at: number
  title: string
  detail: string
  /** La entrega que abre al pulsar. */
  delivery?: string
}

/** Todo lo que ha pasado, lo último primero: entregas, premios al cumplirlos y publicaciones del muro. */
export function activity(list: Delivery[], posts: { at: number; text: string }[]): Activity[] {
  const out: Activity[] = posts.map((p) => ({ at: p.at, title: 'Publicaste en el muro', detail: p.text }))
  const had = new Set<string>()
  let km = 0
  let count = 0
  for (const d of [...list].sort((a, b) => a.endedAt - b.endedAt)) {
    const what = d.status === 'entregado' ? 'Entrega' : 'Encargo cancelado'
    if (!d.free) out.push({ at: d.endedAt, title: `${what}: ${d.from || '?'} → ${d.to || '?'}`, detail: `${d.game} · ${d.cargo || MODE_LABEL[d.mode]}`, delivery: d.id })
    if (!counts(d)) continue
    km += driven(d)
    if (!d.free) count++
    for (const a of awards(km, count)) {
      if (!a.done || had.has(a.label)) continue
      had.add(a.label)
      out.push({ at: d.endedAt, title: `Premio conseguido: ${a.label}`, detail: '', delivery: d.id })
    }
  }
  return out.sort((a, b) => b.at - a.at)
}

// ── CSV ─────────────────────────────────────────────────────────────────────

export const CSV_FIELDS: [string, (d: Delivery) => string | number][] = [
  ['Fecha', (d) => d.date], ['Juego', (d) => d.game], ['Modo', (d) => MODE_LABEL[d.mode]], ['Estado', (d) => d.status], ['Categoría', (d) => CATEGORY_LABEL[d.category]],
  ['Origen', (d) => d.from], ['Empresa de origen', (d) => d.fromCompany], ['Destino', (d) => d.to], ['Empresa de destino', (d) => d.toCompany],
  ['Carga', (d) => d.cargo], ['Peso (kg)', (d) => Math.round(d.massKg)], ['Distancia (km)', (d) => d.km.toFixed(1)], ['Prevista (km)', (d) => d.plannedKm],
  ['Conducida (km)', (d) => driven(d).toFixed(1)], ['Ingresos', (d) => d.income], ['XP', (d) => d.xp], ['Penalización', (d) => d.penalty],
  ['Daño de carga (%)', (d) => (d.cargoDamage * 100).toFixed(1)], ['Daño del camión (%)', (d) => (d.truckDamage * 100).toFixed(1)],
  ['Velocidad máxima', (d) => Math.round(d.topKmh)], ['Velocidad media', (d) => Math.round(d.avgKmh ?? 0)], ['Combustible (l)', (d) => d.fuelL.toFixed(1)],
  ['Multas', (d) => d.fines], ['Peajes', (d) => d.tolls], ['Minutos', (d) => Math.round(d.minutes)], ['Camión', (d) => d.truck], ['Matrícula', (d) => d.plate], ['Nota', (d) => d.note],
]

/** CSV para Excel en español: punto y coma (o lo que elijas), coma decimal y marca de UTF-8. `skip` son las columnas que no quieres. */
export function toCsv(list: Delivery[], sep = ';', skip: string[] = []): string {
  const fields = CSV_FIELDS.filter(([h]) => !skip.includes(h))
  const cell = (v: string | number) => {
    let s = String(v)
    // con la coma como separador, los decimales se quedan con punto
    if (sep !== ',' && /^-?\d+\.\d+$/.test(s)) s = s.replace('.', ',')
    // un texto del juego o una nota que empiece por «=» no debe ejecutarse como fórmula
    if (/^[=+@\t]/.test(s)) s = `'${s}`
    return s.includes(sep) || /["\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const rows = [fields.map(([h]) => h), ...list.map((d) => fields.map(([, f]) => f(d)))]
  return '﻿' + rows.map((r) => r.map(cell).join(sep)).join('\r\n')
}
