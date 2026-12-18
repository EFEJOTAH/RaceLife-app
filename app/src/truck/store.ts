// Guardado de las entregas, la empresa y los ajustes de camiones, y el estado en directo.
import { db } from '../db/db'
import { getMeta, setMeta } from '../db/repo'
import { addFree, applyEvent, jobKey, localDate, track, type Delivery, type Job, type TruckEvent, type TruckGame, type TruckMode, type TruckSample } from './logbook'
import { METRIC, type Units } from './units'

export interface Company {
  name: string
  about: string
  rules: string
  founded: string
  /** Metas de kilómetros (0 = sin meta). */
  monthKm: number
  yearKm: number
  country?: string
  /** Imagen pequeña como data:image/… */
  logo?: string
  monthEts2?: number
  monthAts?: number
  monthWot?: number
}
/** Encargo que te pones tú; se da por hecho al entregar algo que encaje. */
export interface Order {
  id: string
  from: string
  to: string
  cargo: string
  game?: TruckGame
  km?: number
  /** AAAA-MM-DD: el último día que vale. */
  expires?: string
  note?: string
  /** El que has aceptado y estás haciendo (solo uno). */
  active?: boolean
  doneBy?: string
}
export interface Post {
  id: string
  at: number
  text: string
  pinned?: boolean
  image?: string
}
export const SERVERS = ['Oficial', 'TruckersMP', 'HaulMP', 'TrucklineMP'] as const
export interface Convoy {
  id: string
  /** AAAA-MM-DDTHH:mm, hora local. */
  at: string
  game: TruckGame
  server: string
  name: string
  from: string
  to: string
  about: string
  people: string
}
export interface Driver {
  about: string
  discord: string
  truckersmp: string
  steam: string
}
export interface TruckSettings {
  updatedAt: number
  company: Company
  orders: Order[]
  posts?: Post[]
  convoys?: Convoy[]
  driver?: Driver
}

export const emptySettings = (): TruckSettings => ({ updatedAt: 0, company: { name: '', about: '', rules: '', founded: '', monthKm: 0, yearKm: 0 }, orders: [], posts: [], convoys: [] })
export const getSettings = async () => (await getMeta<TruckSettings>('truck')) ?? emptySettings()
export async function saveSettings(patch: (s: TruckSettings) => Partial<TruckSettings>): Promise<void> {
  await db.transaction('rw', db.meta, async () => {
    const s = await getSettings()
    await setMeta('truck', { ...s, ...patch(s), updatedAt: Math.max(Date.now(), s.updatedAt + 1) })
  })
}

// ── Ajustes de este aparato (no viajan en la copia: llevan los enlaces secretos de Discord) ──

export const OVERLAY_FIELDS = [
  ['speed', 'Velocidad y límite'], ['route', 'Origen y destino'], ['cargo', 'Carga'], ['distance', 'Distancia'], ['damage', 'Daños'], ['order', 'Encargo aceptado'],
] as const
export type OverlayField = (typeof OVERLAY_FIELDS)[number][0]
export const OVERLAY_POSITIONS = [['tl', 'Arriba izquierda'], ['tc', 'Arriba centro'], ['tr', 'Arriba derecha'], ['bl', 'Abajo izquierda'], ['bc', 'Abajo centro'], ['br', 'Abajo derecha']] as const

export interface Prefs {
  units: Units
  game: TruckGame | ''
  mode: TruckMode | ''
  csvSep: ';' | ',' | '\t'
  csvSkip: string[]
  beep: { on: boolean; kmh: number; sound: 'pitido' | 'doble' | 'campana' }
  overlay: { on: boolean; pos: string; fields: OverlayField[] }
  stream: boolean
  notify: boolean
  discord: { ETS2: string; ATS: string }
}
export const defaultPrefs = (): Prefs => ({
  units: { ...METRIC }, game: '', mode: '', csvSep: ';', csvSkip: [],
  beep: { on: false, kmh: 92, sound: 'pitido' },
  overlay: { on: false, pos: 'tc', fields: ['speed', 'route', 'cargo', 'distance'] },
  stream: false, notify: true, discord: { ETS2: '', ATS: '' },
})
export const getPrefs = async (): Promise<Prefs> => ({ ...defaultPrefs(), ...(await getMeta<Partial<Prefs>>('truckPrefs')) })
export async function savePrefs(patch: Partial<Prefs>): Promise<void> {
  await db.transaction('rw', db.meta, async () => setMeta('truckPrefs', { ...(await getPrefs()), ...patch }))
}

// ── Entregas ────────────────────────────────────────────────────────────────

export const listDeliveries = async (): Promise<Delivery[]> => (await db.deliveries.toArray()).sort((a, b) => b.endedAt - a.endedAt)
export const deleteDelivery = (id: string) => db.deliveries.delete(id)
export const setNote = (id: string, note: string) =>
  db.deliveries.where('id').equals(id).modify((d) => {
    d.note = note
    d.updatedAt = Math.max(Date.now(), d.updatedAt + 1)
  })

const same = (a: string, b: string) => !a.trim() || a.trim().toLowerCase() === b.trim().toLowerCase()
export const expired = (o: Order, today = localDate(Date.now())) => !o.doneBy && !!o.expires && o.expires < today
export const orderFits = (o: Order, d: Delivery) =>
  !o.doneBy && !expired(o, d.date) && (!o.game || o.game === d.game) && !!o.to.trim() && same(o.to, d.to) && same(o.from, d.from) && same(o.cargo, d.cargo)

export async function saveDelivery(d: Delivery): Promise<void> {
  await db.deliveries.put(d)
  if (d.status !== 'entregado') return
  await saveSettings((s) => {
    // si encaja el que tienes aceptado, es ese
    const hit = s.orders.find((o) => o.active && orderFits(o, d)) ?? s.orders.find((o) => orderFits(o, d))
    return hit ? { orders: s.orders.map((o) => (o === hit ? { ...o, doneBy: d.id, active: false } : o)) } : {}
  })
}

// ── En directo ──────────────────────────────────────────────────────────────

export type TruckMessage = TruckSample | TruckEvent | { type: 'truckStatus'; game: TruckGame | null }
export interface TruckLive {
  game?: TruckGame
  sample?: TruckSample
  job?: Job
  last?: Delivery
}

let state: TruckLive = {}
const listeners = new Set<(s: TruckLive) => void>()
const publish = (patch: TruckLive) => {
  state = { ...state, ...patch }
  for (const l of listeners) l(state)
}
export const truckState = () => state
export function subscribeTruck(l: (s: TruckLive) => void) {
  listeners.add(l)
  return () => void listeners.delete(l)
}

let job: Job | undefined
// conducción sin encargo: se suma en memoria y se guarda cada pocos segundos
let free: Delivery | undefined
let freeId = ''
let freeAt: number | undefined
let freeOdo: number | undefined
let freeSavedAt = 0
let freeDirty = false
let closed: string | undefined
let restored = false
let savedAt = 0
let queue: Promise<unknown> = Promise.resolve()

async function flushFree(): Promise<void> {
  if (free && freeDirty) await db.deliveries.put(free)
  freeDirty = false
  freeAt = freeOdo = undefined
}

async function driveFree(m: TruckSample, now: number): Promise<void> {
  const gap = freeAt === undefined ? 0 : now - freeAt
  const odo = freeOdo === undefined ? 0 : m.odo - freeOdo
  freeAt = now
  freeOdo = m.odo
  const id = `libre-${localDate(now)}-${m.game}`
  if (freeId !== id) {
    await flushFree()
    freeId = id
    freeAt = now
    freeOdo = m.odo
    free = await db.deliveries.get(id)
    return
  }
  if (m.paused || !(gap > 0 && gap < 5000)) return
  free = addFree(free, m, gap, odo > 0 && odo < 5 ? odo : 0, now)
  freeDirty = true
  if (now - freeSavedAt > 5000) {
    freeSavedAt = now
    await db.deliveries.put(free)
    freeDirty = false
  }
}

/** El encargo a medias se guarda cada pocos segundos: cerrar la app no pierde lo conducido. */
async function handle(m: TruckMessage, now: number): Promise<void> {
  if (!restored) {
    job = (await getMeta<Job | null>('truckJob')) ?? undefined
    restored = true
  }
  if (m.type === 'truckStatus') {
    await flushFree()
    if (job) await setMeta('truckJob', job)
    publish(m.game ? { game: m.game } : { game: undefined, sample: undefined })
    return
  }
  let force = false
  if (m.type === 'truck') {
    // tras entregar, el juego tarda un instante en vaciar el encargo: ese no vuelve a empezar
    if (m.job) await flushFree()
    else await driveFree(m, now)
    if (!m.job) closed = undefined
    const next = m.job && jobKey(m.job) === closed ? undefined : track(job, m, now)
    force = next?.key !== job?.key
    job = next
    publish({ game: m.game, sample: m, job })
  } else {
    const r = applyEvent(job, m, now, crypto.randomUUID())
    if (r.delivery) closed = job?.key
    job = r.job
    force = true
    if (r.delivery) await saveDelivery(r.delivery)
    publish({ job, ...(r.delivery ? { last: r.delivery } : {}) })
  }
  if (force || now - savedAt > 5000) {
    savedAt = now
    await setMeta('truckJob', job ?? null)
  }
}

export function onTruckMessage(m: TruckMessage, now = Date.now()): Promise<unknown> {
  queue = queue.then(() => handle(m, now)).catch((e) => console.error('camión:', e))
  return queue
}
