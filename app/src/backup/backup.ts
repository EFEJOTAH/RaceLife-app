import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { db } from '../db/db'
import { getMeta, pruneLapTraces, setMeta, trimSessions } from '../db/repo'
import { CATEGORY_LABEL, EVENT_LABEL, MODE_LABEL, type Delivery } from '../truck/logbook'
import type { TruckSettings } from '../truck/store'
import { getProfile, profileFromJson, profileToJson, type Profile } from '../profile/profile'
import type { Activity, Circuit, LapTrace, Photo, TelemetrySession, Vehicle } from '../domain/types'
import type { Result } from '../domain/results'
import {
  sanitizeActivity, sanitizeCircuit, sanitizeVehicle, validateActivity, validateCircuit, validateVehicle,
} from '../domain/validate'

const FORMAT = 'petrolapp-backup'
/** v2 añade `circuits`. La app lee las copias v1 (sin circuitos) y escribe siempre v2. */
const VERSION = 2
/** Tope por archivo dentro del ZIP: una copia normal pesa kilobytes; esto frena los ZIP «bomba». */
const MAX_ENTRY_BYTES = 50 * 1024 * 1024

export type ImportMode = 'merge' | 'replace'
type Files = Record<string, Uint8Array>
type Row = { id: string; updatedAt: number }

export class BackupError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BackupError'
  }
}

const bad = (why: string) => new BackupError(`La copia de seguridad no es válida: ${why}`)

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function exportBackup(): Promise<Blob> {
  const [vehicles, activities, photos, circuits, laptraces, sessions] = await db.transaction(
    'r', [db.vehicles, db.activities, db.photos, db.circuits, db.laptraces, db.sessions],
    () => Promise.all([db.vehicles.toArray(), db.activities.toArray(), db.photos.toArray(), db.circuits.toArray(), db.laptraces.toArray(), db.sessions.toArray()]),
  )
  const files: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = {}
  const manifestPhotos = []
  for (const p of photos) {
    const bytes = new Uint8Array(p.bytes)
    files[`photos/${p.id}`] = [bytes, { level: 0 }] // las fotos ya vienen comprimidas
    manifestPhotos.push({ id: p.id, mime: p.mime, sha256: await sha256(bytes), updatedAt: p.updatedAt })
  }
  const manifest = {
    format: FORMAT,
    version: VERSION,
    createdAt: new Date().toISOString(),
    counts: {
      vehicles: vehicles.length, activities: activities.length, photos: photos.length, circuits: circuits.length,
    },
    photos: manifestPhotos,
  }
  files['manifest.json'] = strToU8(JSON.stringify(manifest))
  // El perfil (nombre y foto) va dentro de data.json; una copia sin él se importa igual.
  const profile = profileToJson(await getProfile())
  files['data.json'] = strToU8(JSON.stringify({ vehicles, activities, circuits, ...(profile ? { profile } : {}) }))
  // La telemetría va en su propio archivo: una app anterior lo ignora y una copia sin él se importa igual.
  files['telemetry.json'] = strToU8(JSON.stringify({ laptraces, sessions, results: await db.results.toArray() }))
  // Camiones, en su archivo por lo mismo
  files['truck.json'] = strToU8(JSON.stringify({ deliveries: await db.deliveries.toArray(), settings: await getMeta('truck') }))
  return new Blob([zipSync(files) as BlobPart], { type: 'application/zip' })
}

/** Se llama cuando el usuario ya ha descargado o compartido la copia, no antes: así el aviso de 30 días no miente. */
export const recordBackupDone = (): Promise<void> => setMeta('lastBackupAt', Date.now())

function readJson(files: Files, name: string): Record<string, unknown> {
  const raw = files[name]
  if (!raw) throw bad(`falta ${name}.`)
  try {
    const v: unknown = JSON.parse(strFromU8(raw))
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>
  } catch {
    /* cae al error de abajo */
  }
  throw bad(`${name} está dañado.`)
}

function checkRows<T extends Row>(
  rows: unknown[],
  validate: (r: unknown) => string[],
  clean: (r: T) => T,
  label: string,
): Map<string, T> {
  const map = new Map<string, T>()
  for (const r of rows) {
    const rec = r as Partial<Row> | null
    if (!rec || typeof rec.id !== 'string' || rec.id === '' || !Number.isFinite(rec.updatedAt)) {
      throw bad(`un ${label} no tiene identificador o fecha de modificación.`)
    }
    const errors = validate(r)
    if (errors.length) throw bad(`un ${label} es incorrecto (${errors[0]}).`)
    if (map.has(rec.id)) throw bad(`hay un ${label} repetido.`)
    map.set(rec.id, clean(r as T))
  }
  return map
}

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const text = (...v: unknown[]) => v.every((x) => typeof x === 'string' && x !== '')
const finite = (...v: unknown[]) => v.every((x) => Number.isFinite(x))
const nums = (a: unknown, n?: number): a is number[] => Array.isArray(a) && (n === undefined || a.length === n) && finite(...a)

// Una fila de telemetría rota se descarta sin más: no debe impedir que se sincronice todo lo demás.
function isTrace(r: unknown): r is LapTrace {
  const t = r as Partial<LapTrace> | null
  const p = t?.profile
  if (!t || !p || !text(t.id, t.activityId, t.circuitId, t.vehicleId, t.date) || !finite(t.ms, t.lap, t.at, p.step, p.length)) return false
  if (!nums(p.speed)) return false
  const n = p.speed.length
  return [p.brake, p.gas, p.steer, p.gear, p.t, p.x, p.z].every((a) => nums(a, n)) && (p.rpm === undefined || nums(p.rpm, n)) && (p.origin === undefined || nums(p.origin, 2))
}

function isResult(r: unknown): r is Result {
  const x = r as Partial<Result> | null
  if (!x || !text(x.id, x.game) || typeof x.track !== 'string' || !finite(x.at, x.updatedAt) || (x.kind !== 'quali' && x.kind !== 'race')) return false
  return Array.isArray(x.rows) && x.rows.every((c) => !!c && typeof c.name === 'string' && typeof c.car === 'string' && typeof c.cls === 'string' && finite(c.place, c.laps, c.best))
}

function isSession(r: unknown): r is TelemetrySession {
  const s = r as Partial<TelemetrySession> | null
  if (!s || !text(s.id, s.game) || !finite(s.startedAt, s.endedAt, s.maxKmh, s.distanceKm)) return false
  return [s.car, s.track].every((x) => x === undefined || typeof x === 'string') && Array.isArray(s.frames) && s.frames.every((f) => nums(f, 6))
}

// Como la telemetría: una entrega rota se descarta sin impedir que entre lo demás.
const strings = (...v: unknown[]) => v.every((x) => typeof x === 'string')
const optional = (v: unknown, ok: (v: unknown) => boolean) => v === undefined || ok(v)
const every = (v: unknown, ok: (x: any) => boolean) => Array.isArray(v) && v.every(ok)
const isGame = (v: unknown) => v === 'ETS2' || v === 'ATS'
/** Solo imágenes incrustadas: una copia ajena no debe hacer que la app cargue nada de fuera. */
const isImage = (v: unknown) => typeof v === 'string' && v.startsWith('data:image/')

function isDelivery(r: unknown): r is Delivery {
  const d = r as Partial<Delivery> | null
  if (!d || !text(d.id, d.date) || !isGame(d.game) || !Object.hasOwn(MODE_LABEL, String(d.mode)) || !Object.hasOwn(CATEGORY_LABEL, String(d.category))) return false
  if (d.status !== 'entregado' && d.status !== 'cancelado') return false
  if (!finite(d.updatedAt, d.startedAt, d.endedAt, d.minutes, d.km, d.plannedKm, d.massKg, d.income, d.xp, d.penalty, d.cargoDamage, d.truckDamage, d.topKmh, d.fuelL, d.fines, d.fineCount, d.tolls, d.ferries, d.refuelL)) return false
  if (!strings(d.cargo, d.from, d.fromCompany, d.to, d.toCompany, d.market, d.truck, d.plate, d.note)) return false
  if (!optional(d.speeding, (v) => finite(v)) || !optional(d.avgKmh, (v) => finite(v)) || !optional(d.stops, (v) => every(v, (x) => typeof x === 'string'))) return false
  if (!optional(d.events, (v) => every(v, (e) => Array.isArray(e) && e.length === 3 && finite(e[0], e[1]) && Object.hasOwn(EVENT_LABEL, String(e[2]))))) return false
  return every(d.route, (p) => nums(p, 2))
}

function isTruckSettings(r: unknown): r is TruckSettings {
  const s = r as Partial<TruckSettings> | null
  const c = s?.company
  if (!s || !c || !finite(s.updatedAt, c.monthKm, c.yearKm) || !strings(c.name, c.about, c.rules, c.founded)) return false
  if (!optional(c.country, (v) => strings(v)) || !optional(c.logo, isImage) || ![c.monthEts2, c.monthAts, c.monthWot].every((v) => optional(v, (x) => finite(x)))) return false
  const order = (o: any) => !!o && text(o.id) && strings(o.from, o.to, o.cargo) && optional(o.game, isGame) && optional(o.km, (v) => finite(v)) &&
    [o.expires, o.note, o.doneBy].every((v) => optional(v, (x) => strings(x)))
  const post = (p: any) => !!p && text(p.id) && finite(p.at) && strings(p.text) && optional(p.image, isImage)
  const convoy = (x: any) => !!x && text(x.id, x.at) && isGame(x.game) && strings(x.server, x.name, x.from, x.to, x.about, x.people)
  const d = s.driver
  return every(s.orders, order) && optional(s.posts, (v) => every(v, post)) && optional(s.convoys, (v) => every(v, convoy)) &&
    optional(d, () => !!d && strings(d.about, d.discord, d.truckersmp, d.steam))
}

const isNewer = <T extends Row>(incoming: T, existing?: T) => !existing || incoming.updatedAt > existing.updatedAt

export async function importBackup(
  file: Blob,
  mode: ImportMode,
): Promise<{ vehicles: number; activities: number; photos: number; circuits: number }> {
  let files: Files
  let tooBig = false
  try {
    files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
      // Solo se descomprime lo que la app lee, y nada por encima del tope.
      filter: (f) => {
        if (!(f.name === 'manifest.json' || f.name === 'data.json' || f.name === 'telemetry.json' || f.name === 'truck.json' || f.name.startsWith('photos/'))) return false
        if (f.originalSize > MAX_ENTRY_BYTES) {
          tooBig = true
          return false
        }
        return true
      },
    })
  } catch {
    throw bad('el archivo no es un ZIP.')
  }
  if (tooBig) throw bad('contiene un archivo demasiado grande.')

  const manifest = readJson(files, 'manifest.json')
  if (manifest.format !== FORMAT) throw bad('no es una copia de RaceLife.')
  const version = manifest.version
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) throw bad('su versión no se reconoce.')
  if (version > VERSION) {
    throw bad('se creó con una versión más reciente de la app. Actualiza la app e inténtalo de nuevo.')
  }

  const data = readJson(files, 'data.json')
  const { vehicles, activities } = data
  const counts = manifest.counts as Record<string, unknown> | undefined
  const listed = manifest.photos
  // Una copia v1 no tiene circuitos; en v2 son obligatorios y deben cuadrar.
  const hasCircuits = version >= 2
  const circuits = hasCircuits ? data.circuits : []
  if (!Array.isArray(vehicles) || !Array.isArray(activities) || !Array.isArray(listed) || !Array.isArray(circuits)) {
    throw bad('faltan datos.')
  }
  if (
    !counts || counts.vehicles !== vehicles.length ||
    counts.activities !== activities.length || counts.photos !== listed.length ||
    (hasCircuits && counts.circuits !== circuits.length)
  ) {
    throw bad('los recuentos no cuadran.')
  }

  const photos = new Map<string, Photo>()
  for (const mp of listed as Array<Partial<Photo> & { sha256?: unknown }>) {
    if (
      !mp || typeof mp.id !== 'string' || mp.id === '' || typeof mp.mime !== 'string' ||
      typeof mp.sha256 !== 'string' || !Number.isFinite(mp.updatedAt)
    ) {
      throw bad('una foto está mal descrita.')
    }
    if (!mp.mime.startsWith('image/')) throw bad('una foto no es una imagen.')
    if (photos.has(mp.id)) throw bad('hay una foto repetida.')
    const bytes = files[`photos/${mp.id}`]
    if (!bytes) throw bad('falta una foto.')
    if ((await sha256(bytes)) !== mp.sha256) throw bad('una foto está dañada.')
    photos.set(mp.id, { id: mp.id, mime: mp.mime, updatedAt: mp.updatedAt!, bytes: bytes.slice().buffer as ArrayBuffer })
  }

  const vMap = checkRows<Vehicle>(vehicles, validateVehicle, sanitizeVehicle, 'vehículo')
  const aMap = checkRows<Activity>(activities, validateActivity, sanitizeActivity, 'actividad')
  const cMap = checkRows<Circuit>(circuits, validateCircuit, sanitizeCircuit, 'circuito')
  let profile: Profile | undefined
  if (data.profile !== undefined) {
    try {
      profile = profileFromJson(data.profile)
    } catch (e) {
      throw bad(e instanceof Error ? e.message.replace(/\.$/, '') + '.' : 'el perfil es incorrecto.')
    }
  }

  const telemetry = files['telemetry.json'] ? readJson(files, 'telemetry.json') : undefined
  const traces = list(telemetry?.laptraces).filter(isTrace)
  const sessions = list(telemetry?.sessions).filter(isSession)
  const results = list(telemetry?.results).filter(isResult)

  const truck = files['truck.json'] ? readJson(files, 'truck.json') : undefined
  const deliveries = list(truck?.deliveries).filter(isDelivery)
  const truckSettings = isTruckSettings(truck?.settings) ? truck.settings : undefined

  return db.transaction('rw', [db.vehicles, db.activities, db.photos, db.circuits, db.meta, db.laptraces, db.sessions, db.deliveries, db.results], async () => {
    const merging = mode === 'merge'
    // «Sustituir todo» solo vacía los camiones si la copia trae los suyos
    if (truck && !merging) await Promise.all([db.deliveries.clear(), db.meta.delete('truck'), db.meta.delete('truckJob')])
    const known = new Map((await db.deliveries.toArray()).map((d) => [d.id, d]))
    await db.deliveries.bulkPut(deliveries.filter((d) => isNewer(d, known.get(d.id))))
    if (truckSettings) {
      const here = (await db.meta.get('truck'))?.value as TruckSettings | undefined
      if (!here || truckSettings.updatedAt > here.updatedAt) await db.meta.put({ key: 'truck', value: truckSettings })
    }
    const [dbV, dbA, dbP, dbC] = merging
      ? await Promise.all([db.vehicles.toArray(), db.activities.toArray(), db.photos.toArray(), db.circuits.toArray()])
      : [[] as Vehicle[], [] as Activity[], [] as Photo[], [] as Circuit[]]
    const existingV = new Map(dbV.map((v) => [v.id, v]))
    const existingA = new Map(dbA.map((a) => [a.id, a]))
    const existingP = new Set(dbP.map((p) => p.id))
    const existingC = new Map(dbC.map((c) => [c.id, c]))

    for (const v of vMap.values()) {
      if ([v.photoId, v.keyPhotoId].some((id) => id && !photos.has(id) && !existingP.has(id))) {
        throw bad('un vehículo apunta a una foto que no está.')
      }
    }
    for (const c of cMap.values()) {
      if (c.imageId && !photos.has(c.imageId) && !existingP.has(c.imageId)) {
        throw bad('un circuito apunta a una imagen que no está.')
      }
    }
    for (const a of aMap.values()) {
      if (!vMap.has(a.vehicleId) && !existingV.has(a.vehicleId)) {
        throw bad('una actividad apunta a un vehículo que no existe.')
      }
      if (a.circuitId && !cMap.has(a.circuitId) && !existingC.has(a.circuitId)) {
        throw bad('una actividad apunta a un circuito que no existe.')
      }
    }

    if (!merging) {
      // las vueltas se vacían para no dejarlas huérfanas; las sesiones solo si la copia trae telemetría
      await Promise.all([db.vehicles.clear(), db.activities.clear(), db.photos.clear(), db.circuits.clear(), db.laptraces.clear()])
      if (telemetry) await db.sessions.clear()
      if (telemetry?.results) await db.results.clear() // una copia anterior a los resultados no los borra
    }

    const newV = [...vMap.values()].filter((v) => isNewer(v, existingV.get(v.id)))
    const newA = [...aMap.values()].filter((a) => isNewer(a, existingA.get(a.id)))
    const newC = [...cMap.values()].filter((c) => isNewer(c, existingC.get(c.id)))
    const wanted = new Set([...newV.flatMap((v) => [v.photoId, v.keyPhotoId]), ...newC.map((c) => c.imageId)])
    const newP = [...photos.values()].filter((p) => wanted.has(p.id) && !existingP.has(p.id))

    await db.photos.bulkPut(newP)
    await db.vehicles.bulkPut(newV)
    await db.circuits.bulkPut(newC)
    await db.activities.bulkPut(newA)

    // Vueltas: solo las que faltan y cuya actividad, circuito y coche existen aquí.
    const ids = async (t: { toCollection(): { primaryKeys(): PromiseLike<string[]> } }) => new Set(await t.toCollection().primaryKeys())
    const [acts, circs, vehs, have] = await Promise.all([ids(db.activities), ids(db.circuits), ids(db.vehicles), ids(db.laptraces)])
    const newT = traces.filter((t) => !have.has(t.id) && acts.has(t.activityId) && circs.has(t.circuitId) && vehs.has(t.vehicleId))
    await db.laptraces.bulkPut(newT)
    for (const t of newT) await pruneLapTraces(t.circuitId, t.vehicleId)
    await db.sessions.bulkPut(sessions)
    await trimSessions()
    const had = new Map((await db.results.toArray()).map((r) => [r.id, r]))
    await db.results.bulkPut(results.filter((r) => isNewer(r, had.get(r.id))))

    // Perfil: «Sustituir todo» lo cambia por el de la copia (o lo borra si la copia no tiene); «Combinar» solo lo rellena si estaba vacío.
    const local = (await db.meta.get('profile'))?.value as Profile | undefined
    if (!merging) {
      if (profile) await db.meta.put({ key: 'profile', value: profile })
      else await db.meta.delete('profile')
    } else if (profile && !local?.name && !local?.photo) {
      await db.meta.put({ key: 'profile', value: profile })
    }

    if (merging) {
      const used = new Set([...(await db.vehicles.toArray()).flatMap((v) => [v.photoId, v.keyPhotoId]), ...(await db.circuits.toArray()).map((c) => c.imageId)])
      const orphans = (await db.photos.toCollection().primaryKeys()).filter((id) => !used.has(id))
      await db.photos.bulkDelete(orphans)
    }
    return { vehicles: newV.length, activities: newA.length, photos: newP.length, circuits: newC.length }
  })
}
