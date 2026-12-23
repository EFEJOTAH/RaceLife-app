// Libro de ruta del camionero (ETS2 y ATS): de lo que manda el juego a entregas. Sin pantalla ni base de datos.
import { isoDay } from '../lib/format'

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
    id: `libre-${isoDay(now)}-${s.game}`, updatedAt: now, game: s.game, mode: 'camion', status: 'entregado', category: 'real', startedAt: now, endedAt: now,
    date: isoDay(now), minutes: 0, km: 0, plannedKm: 0, cargo: '', massKg: 0, from: '', fromCompany: '', to: '', toCompany: '', market: '', truck: '', plate: '',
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

export const addMonths = (month: string, n: number) => isoDay(new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + n, 15).getTime()).slice(0, 7)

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
      startedAt: job.startedAt, endedAt: now, date: isoDay(now), minutes: job.activeMs / 60000,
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
