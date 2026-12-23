import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { db } from '../db/db'
import { getMeta, pruneLapTraces, RIVAL, setMeta, trimSessions } from '../db/repo'
import type { TruckSettings } from '../truck/store'
import { getProfile, profileFromJson, profileToJson, type Profile } from '../profile/profile'
import type { Activity, Circuit, Photo, Vehicle } from '../domain/types'
import {
  sanitizeActivity, sanitizeCircuit, sanitizeVehicle, validateActivity, validateCircuit, validateVehicle,
} from '../domain/validate'
import { isDelivery, isResult, isSession, isTrace, isTruckSettings, list } from './check'

const FORMAT = 'petrolapp-backup'
/** v2 añade `circuits`. La app lee las copias v1 (sin circuitos) y escribe siempre v2. */
const VERSION = 2
/** Tope por archivo dentro del ZIP, contra los ZIP «bomba». Las vueltas grabadas pesan mucho más que lo demás: con el mismo tope, una copia propia con cientos de ellas no se podría recuperar. */
const maxBytes = (name: string) => (name === 'telemetry.json' ? 400 : 50) * 1024 * 1024
const JSON_FILES = ['manifest.json', 'data.json', 'telemetry.json', 'truck.json']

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
  for (const p of photos.filter((x) => !x.id.startsWith('game-'))) { // las del juego se vuelven a sacar solas
    const bytes = new Uint8Array(p.bytes)
    files[`photos/${p.id}`] = [bytes, { level: 0 }] // las fotos ya vienen comprimidas
    manifestPhotos.push({ id: p.id, mime: p.mime, sha256: await sha256(bytes), updatedAt: p.updatedAt })
  }
  const manifest = {
    format: FORMAT,
    version: VERSION,
    createdAt: new Date().toISOString(),
    counts: {
      vehicles: vehicles.length, activities: activities.length, photos: manifestPhotos.length, circuits: circuits.length,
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

const isNewer = <T extends Row>(incoming: T, existing?: T) => !existing || incoming.updatedAt > existing.updatedAt
const byId = <T extends { id: string }>(rows: T[]) => new Map(rows.map((r) => [r.id, r]))

/** Descomprime solo lo que la app lee, y nada por encima del tope. */
function unzip(bytes: Uint8Array): Files {
  let tooBig = false
  let files: Files
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        if (!JSON_FILES.includes(f.name) && !f.name.startsWith('photos/')) return false
        if (f.originalSize <= maxBytes(f.name)) return true
        tooBig = true
        return false
      },
    })
  } catch {
    throw bad('el archivo no es un ZIP.')
  }
  if (tooBig) throw bad('contiene un archivo demasiado grande.')
  return files
}

async function readPhotos(listed: unknown[], files: Files): Promise<Map<string, Photo>> {
  const photos = new Map<string, Photo>()
  for (const mp of listed as Array<Partial<Photo> & { sha256?: unknown }>) {
    if (!mp || typeof mp.id !== 'string' || mp.id === '' || typeof mp.mime !== 'string' || typeof mp.sha256 !== 'string' || !Number.isFinite(mp.updatedAt)) {
      throw bad('una foto está mal descrita.')
    }
    if (!mp.mime.startsWith('image/')) throw bad('una foto no es una imagen.')
    if (photos.has(mp.id)) throw bad('hay una foto repetida.')
    const bytes = files[`photos/${mp.id}`]
    if (!bytes) throw bad('falta una foto.')
    if ((await sha256(bytes)) !== mp.sha256) throw bad('una foto está dañada.')
    photos.set(mp.id, { id: mp.id, mime: mp.mime, updatedAt: mp.updatedAt!, bytes: bytes.slice().buffer as ArrayBuffer })
  }
  return photos
}

function readProfile(json: unknown): Profile | undefined {
  if (json === undefined) return undefined
  try {
    return profileFromJson(json)
  } catch (e) {
    throw bad(e instanceof Error ? e.message.replace(/\.$/, '') + '.' : 'el perfil es incorrecto.')
  }
}

/** Lee y comprueba la copia entera sin tocar la base: si algo está mal, lanza un BackupError con el motivo. */
async function parseBackup(file: Blob) {
  const files = unzip(new Uint8Array(await file.arrayBuffer()))
  const manifest = readJson(files, 'manifest.json')
  if (manifest.format !== FORMAT) throw bad('no es una copia de RaceLife.')
  const version = manifest.version
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) throw bad('su versión no se reconoce.')
  if (version > VERSION) throw bad('se creó con una versión más reciente de la app. Actualiza la app e inténtalo de nuevo.')

  const data = readJson(files, 'data.json')
  const { vehicles, activities } = data
  const counts = manifest.counts as Record<string, unknown> | undefined
  const listed = manifest.photos
  // Una copia v1 no tiene circuitos; en v2 son obligatorios y deben cuadrar.
  const hasCircuits = version >= 2
  const circuits = hasCircuits ? data.circuits : []
  if (!Array.isArray(vehicles) || !Array.isArray(activities) || !Array.isArray(listed) || !Array.isArray(circuits)) throw bad('faltan datos.')
  if (
    !counts || counts.vehicles !== vehicles.length || counts.activities !== activities.length || counts.photos !== listed.length ||
    (hasCircuits && counts.circuits !== circuits.length)
  ) {
    throw bad('los recuentos no cuadran.')
  }

  const telemetry = files['telemetry.json'] ? readJson(files, 'telemetry.json') : undefined
  const truck = files['truck.json'] ? readJson(files, 'truck.json') : undefined
  return {
    photos: await readPhotos(listed, files),
    vehicles: checkRows<Vehicle>(vehicles, validateVehicle, sanitizeVehicle, 'vehículo'),
    activities: checkRows<Activity>(activities, validateActivity, sanitizeActivity, 'actividad'),
    circuits: checkRows<Circuit>(circuits, validateCircuit, sanitizeCircuit, 'circuito'),
    profile: readProfile(data.profile),
    // telemetría y camiones: una fila rota se descarta sin impedir que entre lo demás
    traces: list(telemetry?.laptraces).filter(isTrace),
    sessions: list(telemetry?.sessions).filter(isSession),
    results: list(telemetry?.results).filter(isResult),
    deliveries: list(truck?.deliveries).filter(isDelivery),
    truckSettings: isTruckSettings(truck?.settings) ? truck.settings : undefined,
    /** Qué trae la copia: «Sustituir todo» no vacía lo que una copia antigua no lleva. */
    has: { telemetry: !!telemetry, results: !!telemetry?.results, truck: !!truck },
  }
}
type Parsed = Awaited<ReturnType<typeof parseBackup>>

/** Nada de la copia puede apuntar a una foto, un coche o un circuito que no esté ni en ella ni aquí. */
function checkLinks(b: Parsed, here: { photos: Set<string>; vehicles: Map<string, Vehicle>; circuits: Map<string, Circuit> }): void {
  const photo = (id?: string) => !id || b.photos.has(id) || here.photos.has(id)
  for (const v of b.vehicles.values()) if (!photo(v.photoId) || !photo(v.keyPhotoId)) throw bad('un vehículo apunta a una foto que no está.')
  for (const c of b.circuits.values()) if (!photo(c.imageId)) throw bad('un circuito apunta a una imagen que no está.')
  for (const a of b.activities.values()) {
    if (!b.vehicles.has(a.vehicleId) && !here.vehicles.has(a.vehicleId)) throw bad('una actividad apunta a un vehículo que no existe.')
    if (a.circuitId && !b.circuits.has(a.circuitId) && !here.circuits.has(a.circuitId)) throw bad('una actividad apunta a un circuito que no existe.')
  }
}

const keys = async (t: { toCollection(): { primaryKeys(): PromiseLike<string[]> } }) => new Set(await t.toCollection().primaryKeys())

/** «Sustituir todo»: vacía lo que la copia va a poner. Las vueltas, siempre, para no dejarlas huérfanas. */
async function clearFor(has: Parsed['has']): Promise<void> {
  await Promise.all([db.vehicles, db.activities, db.photos, db.circuits, db.laptraces].map((t) => t.clear()))
  if (has.telemetry) await db.sessions.clear()
  if (has.results) await db.results.clear()
  if (has.truck) await Promise.all([db.deliveries.clear(), db.meta.delete('truck'), db.meta.delete('truckJob')])
}

async function putTelemetry(b: Parsed): Promise<void> {
  // solo las vueltas que faltan y cuya actividad, circuito y coche existen aquí
  const [acts, circs, vehs, have] = await Promise.all([keys(db.activities), keys(db.circuits), keys(db.vehicles), keys(db.laptraces)])
  const traces = b.traces.filter((t) => !have.has(t.id) && circs.has(t.circuitId) && (t.rival ? t.vehicleId === RIVAL : acts.has(t.activityId) && vehs.has(t.vehicleId)))
  await db.laptraces.bulkPut(traces)
  // una vez por circuito y coche, no una por vuelta
  for (const t of new Map(traces.map((t) => [`${t.circuitId}|${t.vehicleId}`, t])).values()) await pruneLapTraces(t.circuitId, t.vehicleId)
  await db.sessions.bulkPut(b.sessions)
  await trimSessions()
  const results = byId(await db.results.toArray())
  await db.results.bulkPut(b.results.filter((r) => isNewer(r, results.get(r.id))))
}

async function putTruck(b: Parsed): Promise<void> {
  const known = byId(await db.deliveries.toArray())
  await db.deliveries.bulkPut(b.deliveries.filter((d) => isNewer(d, known.get(d.id))))
  const here = await getMeta<TruckSettings>('truck')
  if (b.truckSettings && (!here || b.truckSettings.updatedAt > here.updatedAt)) await setMeta('truck', b.truckSettings)
}

/** «Sustituir todo» cambia el perfil por el de la copia (o lo borra si no tiene); «Combinar» solo lo rellena si estaba vacío. */
async function putProfile(profile: Profile | undefined, merging: boolean): Promise<void> {
  const here = merging ? await getMeta<Profile>('profile') : undefined
  if (profile && !here?.name && !here?.photo) await setMeta('profile', profile)
  else if (!merging) await db.meta.delete('profile')
}

async function dropOrphanPhotos(): Promise<void> {
  const used = new Set([...(await db.vehicles.toArray()).flatMap((v) => [v.photoId, v.keyPhotoId]), ...(await db.circuits.toArray()).map((c) => c.imageId)])
  await db.photos.bulkDelete([...(await keys(db.photos))].filter((id) => !used.has(id)))
}

export async function importBackup(file: Blob, mode: ImportMode): Promise<{ vehicles: number; activities: number; photos: number; circuits: number }> {
  const b = await parseBackup(file)
  const merging = mode === 'merge'
  // todo o nada: si algo falla a mitad, la base se queda como estaba
  return db.transaction('rw', [db.vehicles, db.activities, db.photos, db.circuits, db.meta, db.laptraces, db.sessions, db.deliveries, db.results], async () => {
    if (!merging) await clearFor(b.has)
    const [vs, as, cs, photos] = await Promise.all([db.vehicles.toArray(), db.activities.toArray(), db.circuits.toArray(), keys(db.photos)])
    const here = { vehicles: byId(vs), activities: byId(as), circuits: byId(cs), photos }
    checkLinks(b, here)

    const newer = <T extends Row>(rows: Map<string, T>, mine: Map<string, T>) => [...rows.values()].filter((r) => isNewer(r, mine.get(r.id)))
    const vehicles = newer(b.vehicles, here.vehicles)
    const activities = newer(b.activities, here.activities)
    const circuits = newer(b.circuits, here.circuits)
    const wanted = new Set([...vehicles.flatMap((v) => [v.photoId, v.keyPhotoId]), ...circuits.map((c) => c.imageId)])
    const newPhotos = [...b.photos.values()].filter((p) => wanted.has(p.id) && !photos.has(p.id))
    await db.photos.bulkPut(newPhotos)
    await db.vehicles.bulkPut(vehicles)
    await db.circuits.bulkPut(circuits)
    await db.activities.bulkPut(activities)

    await putTelemetry(b)
    await putTruck(b)
    await putProfile(b.profile, merging)
    if (merging) await dropOrphanPhotos()
    return { vehicles: vehicles.length, activities: activities.length, photos: newPhotos.length, circuits: circuits.length }
  })
}
