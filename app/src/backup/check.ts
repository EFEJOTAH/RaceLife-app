// Lo que llega en una copia se comprueba fila a fila: lo que no cuadra no entra en la base.
import type { Result } from '../domain/results'
import type { LapTrace, TelemetrySession } from '../domain/types'
import { CATEGORY_LABEL, EVENT_LABEL, MODE_LABEL, type Delivery } from '../truck/logbook'
import type { Convoy, Order, Post, TruckSettings } from '../truck/store'

export const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const text = (...v: unknown[]) => v.every((x) => typeof x === 'string' && x !== '')
const finite = (...v: unknown[]) => v.every((x) => Number.isFinite(x))
const nums = (a: unknown, n?: number): a is number[] => Array.isArray(a) && (n === undefined || a.length === n) && finite(...a)

// Una fila de telemetría rota se descarta sin más: no debe impedir que se sincronice todo lo demás.
export function isTrace(r: unknown): r is LapTrace {
  const t = r as Partial<LapTrace> | null
  const p = t?.profile
  if (!t || !p || !text(t.id, t.activityId, t.circuitId, t.vehicleId, t.date) || !finite(t.ms, t.lap, t.at, p.step, p.length)) return false
  if (!nums(p.speed)) return false
  const n = p.speed.length
  return [p.brake, p.gas, p.steer, p.gear, p.t, p.x, p.z].every((a) => nums(a, n)) && [p.rpm, p.slip, p.wheel, p.off].every((a) => a === undefined || nums(a, n)) && (p.origin === undefined || nums(p.origin, 2)) &&
    (t.rival === undefined || (finite(t.rival.session) && typeof t.rival.car === 'string' && typeof t.rival.cls === 'string')) &&
    (t.cond === undefined || (!!t.cond && [t.cond.fuel, t.cond.wear, t.cond.air, t.cond.road].every((v) => v === undefined || finite(v)) && (t.cond.tyre === undefined || typeof t.cond.tyre === 'string')))
}

export function isResult(r: unknown): r is Result {
  const x = r as Partial<Result> | null
  if (!x || !text(x.id, x.game) || typeof x.track !== 'string' || !finite(x.at, x.updatedAt) || (x.kind !== 'quali' && x.kind !== 'race')) return false
  return Array.isArray(x.rows) && x.rows.every((c) => !!c && typeof c.name === 'string' && typeof c.car === 'string' && typeof c.cls === 'string' && finite(c.place, c.laps, c.best))
}

export function isSession(r: unknown): r is TelemetrySession {
  const s = r as Partial<TelemetrySession> | null
  if (!s || !text(s.id, s.game) || !finite(s.startedAt, s.endedAt, s.maxKmh, s.distanceKm)) return false
  return [s.car, s.track].every((x) => x === undefined || typeof x === 'string') && Array.isArray(s.frames) && s.frames.every((f) => nums(f, 6))
}

// Como la telemetría: una entrega rota se descarta sin impedir que entre lo demás.
const strings = (...v: unknown[]) => v.every((x) => typeof x === 'string')
const optional = (v: unknown, ok: (v: unknown) => boolean) => v === undefined || ok(v)
const every = (v: unknown, ok: (x: unknown) => boolean) => Array.isArray(v) && v.every(ok)
/** Cada elemento, visto como un objeto con lo que se espera de él (todo por comprobar). */
const everyRow = <T>(v: unknown, ok: (x: Partial<T>) => boolean) => every(v, (x) => !!x && typeof x === 'object' && ok(x as Partial<T>))
const isGame = (v: unknown) => v === 'ETS2' || v === 'ATS'
/** Solo imágenes incrustadas: una copia ajena no debe hacer que la app cargue nada de fuera. */
const isImage = (v: unknown) => typeof v === 'string' && v.startsWith('data:image/')

export function isDelivery(r: unknown): r is Delivery {
  const d = r as Partial<Delivery> | null
  if (!d || !text(d.id, d.date) || !isGame(d.game) || !Object.hasOwn(MODE_LABEL, String(d.mode)) || !Object.hasOwn(CATEGORY_LABEL, String(d.category))) return false
  if (d.status !== 'entregado' && d.status !== 'cancelado') return false
  if (!finite(d.updatedAt, d.startedAt, d.endedAt, d.minutes, d.km, d.plannedKm, d.massKg, d.income, d.xp, d.penalty, d.cargoDamage, d.truckDamage, d.topKmh, d.fuelL, d.fines, d.fineCount, d.tolls, d.ferries, d.refuelL)) return false
  if (!strings(d.cargo, d.from, d.fromCompany, d.to, d.toCompany, d.market, d.truck, d.plate, d.note)) return false
  if (!optional(d.speeding, (v) => finite(v)) || !optional(d.avgKmh, (v) => finite(v)) || !optional(d.stops, (v) => every(v, (x) => typeof x === 'string'))) return false
  if (!optional(d.events, (v) => every(v, (e) => Array.isArray(e) && e.length === 3 && finite(e[0], e[1]) && Object.hasOwn(EVENT_LABEL, String(e[2]))))) return false
  return every(d.route, (p) => nums(p, 2))
}

export function isTruckSettings(r: unknown): r is TruckSettings {
  const s = r as Partial<TruckSettings> | null
  const c = s?.company
  if (!s || !c || !finite(s.updatedAt, c.monthKm, c.yearKm) || !strings(c.name, c.about, c.rules, c.founded)) return false
  if (!optional(c.country, (v) => strings(v)) || !optional(c.logo, isImage) || ![c.monthEts2, c.monthAts, c.monthWot].every((v) => optional(v, (x) => finite(x)))) return false
  const order = (o: Partial<Order>) => text(o.id) && strings(o.from, o.to, o.cargo) && optional(o.game, isGame) && optional(o.km, (v) => finite(v)) &&
    [o.expires, o.note, o.doneBy].every((v) => optional(v, (x) => strings(x)))
  const post = (p: Partial<Post>) => text(p.id) && finite(p.at) && strings(p.text) && optional(p.image, isImage)
  const convoy = (x: Partial<Convoy>) => text(x.id, x.at) && isGame(x.game) && strings(x.server, x.name, x.from, x.to, x.about, x.people)
  const d = s.driver
  return everyRow(s.orders, order) && optional(s.posts, (v) => everyRow(v, post)) && optional(s.convoys, (v) => everyRow(v, convoy)) &&
    optional(d, () => !!d && strings(d.about, d.discord, d.truckersmp, d.steam))
}
