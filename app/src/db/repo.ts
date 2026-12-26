import { trackCountry } from '../circuits/realTracks'
import { countryName } from '../domain/countries'
import { circuitKind } from '../domain/circuitShape'
import type { Activity, Circuit, LapTrace, Photo, TelemetrySession, Vehicle } from '../domain/types'
import { ValidationError, validateActivity, validateCircuit, validateVehicle } from '../domain/validate'
import { db } from './db'
import type { Result } from '../domain/results'

export type VehicleInput = Omit<Vehicle, 'id' | 'updatedAt' | 'photoId' | 'keyPhotoId'> & { id?: string }
export type ActivityInput = Omit<Activity, 'id' | 'updatedAt'> & { id?: string }
export type CircuitInput = Omit<Circuit, 'id' | 'updatedAt'> & { id?: string }
export type PhotoInput = { bytes: ArrayBuffer; mime: string }

/** Siempre estrictamente mayor que la versión anterior, aunque el reloj no avance. */
const nextStamp = (prev?: number) => Math.max(Date.now(), (prev ?? 0) + 1)

export const listVehicles = (): Promise<Vehicle[]> => db.vehicles.toArray()
export const listActivities = (): Promise<Activity[]> => db.activities.toArray()
export const listCircuits = (): Promise<Circuit[]> => db.circuits.toArray()
/** Las actividades de un circuito, sin leer las demás. */
export const listCircuitActivities = (circuitId: string): Promise<Activity[]> => db.activities.where('circuitId').equals(circuitId).toArray()
export const getActivity = (id: string): Promise<Activity | undefined> => db.activities.get(id)
export const getVehicle = (id: string): Promise<Vehicle | undefined> => db.vehicles.get(id)
export const getCircuit = (id: string): Promise<Circuit | undefined> => db.circuits.get(id)
export const getPhoto = (id: string): Promise<Photo | undefined> => db.photos.get(id)

export async function saveVehicle(input: VehicleInput, photo?: PhotoInput | null): Promise<Vehicle> {
  const id = input.id ?? crypto.randomUUID()
  const errors = validateVehicle({ ...input, id, updatedAt: 0 })
  if (errors.length) throw new ValidationError(errors)

  return db.transaction('rw', db.vehicles, db.photos, async () => {
    const existing = await db.vehicles.get(id)
    const updatedAt = nextStamp(existing?.updatedAt)
    let photoId = existing?.photoId
    if (photo !== undefined) {
      if (photoId) await db.photos.delete(photoId)
      photoId = undefined
      if (photo) {
        photoId = crypto.randomUUID()
        await db.photos.put({ id: photoId, bytes: photo.bytes, mime: photo.mime, updatedAt })
      }
    }
    const vehicle: Vehicle = { ...input, id, updatedAt, photoId }
    if (photoId === undefined) delete vehicle.photoId
    // la llave solo la cambia setVehicleKey: editar el coche la conserva
    if (existing?.keyPhotoId !== undefined) vehicle.keyPhotoId = existing.keyPhotoId
    await db.vehicles.put(vehicle)
    return vehicle
  })
}

/** Cambia la foto de la llave de un coche; `null` la quita y deja el llavero dibujado. */
export function setVehicleKey(vehicleId: string, photo: PhotoInput | null): Promise<void> {
  return db.transaction('rw', db.vehicles, db.photos, async () => {
    const vehicle = await db.vehicles.get(vehicleId)
    if (!vehicle) return
    const updatedAt = nextStamp(vehicle.updatedAt)
    if (vehicle.keyPhotoId) await db.photos.delete(vehicle.keyPhotoId)
    const keyPhotoId = photo ? crypto.randomUUID() : ''
    if (photo) await db.photos.put({ id: keyPhotoId, bytes: photo.bytes, mime: photo.mime, updatedAt })
    await db.vehicles.put({ ...vehicle, keyPhotoId, updatedAt })
  })
}

/** La foto que trae el juego para ese coche: va aparte de la suya, que puede ser una que subiste tú. */
export const gamePhotoId = (vehicleId: string): string => `game-${vehicleId}`
export const saveGamePhoto = (vehicleId: string, photo: PhotoInput): Promise<unknown> => db.photos.put({ id: gamePhotoId(vehicleId), ...photo, updatedAt: Date.now() })
export const listPhotoIds = async (): Promise<Set<string>> => new Set(await db.photos.toCollection().primaryKeys())

/** Junta dos fichas que son el mismo coche: `fromId` desaparece y sus sesiones y vueltas pasan a `intoId`. No se pierde ningún tiempo. */
export function mergeVehicles(fromId: string, intoId: string): Promise<void> {
  return db.transaction('rw', db.vehicles, db.activities, db.photos, db.laptraces, async () => {
    const [from, into] = [await db.vehicles.get(fromId), await db.vehicles.get(intoId)]
    if (!from || !into || fromId === intoId) return
    await db.activities.where('vehicleId').equals(fromId).modify((a) => { a.vehicleId = intoId; a.updatedAt = nextStamp(a.updatedAt) })
    const traces = await db.laptraces.where('vehicleId').equals(fromId).toArray()
    await db.laptraces.where('vehicleId').equals(fromId).modify({ vehicleId: intoId })
    for (const c of new Set(traces.map((t) => t.circuitId))) await pruneLapTraces(c, intoId)
    // lo que le falte a la que se queda (foto, llave, notas…) se coge de la otra
    const simulators = [...new Set([...(into.simulators ?? []), ...(from.simulators ?? [])])].slice(0, 10)
    const photo = into.photoId ? {} : { photoId: from.photoId, photoCredit: from.photoCredit }
    const merged: Vehicle = { ...from, ...into, ...photo, ...(simulators.length ? { simulators } : {}), updatedAt: nextStamp(into.updatedAt) }
    for (const k of ['photoId', 'photoCredit'] as const) if (merged[k] === undefined) delete merged[k]
    const kept = [merged.photoId, merged.keyPhotoId]
    await db.photos.bulkDelete([from.photoId, from.keyPhotoId, gamePhotoId(fromId)].filter((p): p is string => !!p && !kept.includes(p)))
    await db.vehicles.delete(fromId)
    await db.vehicles.put(merged)
  })
}

export function deleteVehicle(id: string): Promise<void> {
  return db.transaction('rw', db.vehicles, db.activities, db.photos, db.laptraces, async () => {
    const vehicle = await db.vehicles.get(id)
    if (!vehicle) return
    await db.activities.where('vehicleId').equals(id).delete()
    await db.laptraces.where('vehicleId').equals(id).delete()
    if (vehicle.photoId) await db.photos.delete(vehicle.photoId)
    if (vehicle.keyPhotoId) await db.photos.delete(vehicle.keyPhotoId)
    await db.photos.delete(gamePhotoId(id))
    await db.vehicles.delete(id)
  })
}

export async function saveActivity(input: ActivityInput): Promise<Activity> {
  const id = input.id ?? crypto.randomUUID()
  const errors = validateActivity({ ...input, id, updatedAt: 0 })
  if (errors.length) throw new ValidationError(errors)

  return db.transaction('rw', db.vehicles, db.activities, db.circuits, async () => {
    if (!(await db.vehicles.get(input.vehicleId))) throw new Error('El vehículo no existe.')
    if (input.circuitId !== undefined && !(await db.circuits.get(input.circuitId))) {
      throw new Error('El circuito no existe.')
    }
    const existing = await db.activities.get(id)
    const activity: Activity = { ...input, id, updatedAt: nextStamp(existing?.updatedAt) }
    await db.activities.put(activity)
    return activity
  })
}

export const deleteActivity = (id: string): Promise<void> =>
  db.transaction('rw', db.activities, db.laptraces, async () => {
    await db.laptraces.where('activityId').equals(id).delete()
    await db.activities.delete(id)
  })

/** «Enzo E Dino», como lo escribe el juego, es «Enzo e Dino». */
const tidyName = (name: string) => name.trim().replace(/(?<=\S )(E|Y|De|Del|Di|Du|Do|Da)(?= \S)/g, (w) => w.toLowerCase())
/** El país y la bandera de un circuito conocido que no los tiene. */
const homeOf = (c: Pick<Circuit, 'name' | 'kind' | 'country' | 'countryCode'>): Partial<Circuit> => {
  const code = c.kind === 'circuit' && !c.country && !c.countryCode ? trackCountry(c.name) : undefined
  return code ? { countryCode: code, country: countryName(code) } : {}
}

export async function saveCircuit(input: CircuitInput): Promise<Circuit> {
  const id = input.id ?? crypto.randomUUID()
  const errors = validateCircuit({ ...input, id, updatedAt: 0 })
  if (errors.length) throw new ValidationError(errors)

  return db.transaction('rw', db.circuits, async () => {
    const existing = await db.circuits.get(id)
    // un circuito cuyo recorrido no se cierra es un tramo
    const circuit: Circuit = { ...input, ...homeOf(input), id, name: tidyName(input.name), kind: circuitKind(input), updatedAt: nextStamp(existing?.updatedAt) }
    // editar el circuito no debe quitarle la imagen que se subió
    if (circuit.imageId === undefined && existing?.imageId) circuit.imageId = existing.imageId
    await db.circuits.put(circuit)
    return circuit
  })
}

/** Pone, cambia (`photo`) o quita (`null`) la imagen del circuito. La imagen anterior se borra. */
export async function setCircuitImage(circuitId: string, photo: PhotoInput | null): Promise<Circuit> {
  return db.transaction('rw', db.circuits, db.photos, async () => {
    const circuit = await db.circuits.get(circuitId)
    if (!circuit) throw new Error('El circuito ya no existe.')
    const updatedAt = nextStamp(circuit.updatedAt)
    if (circuit.imageId) await db.photos.delete(circuit.imageId)
    const next: Circuit = { ...circuit, updatedAt }
    delete next.imageId
    if (photo) {
      next.imageId = crypto.randomUUID()
      await db.photos.put({ id: next.imageId, bytes: photo.bytes, mime: photo.mime, updatedAt })
    }
    await db.circuits.put(next)
    return next
  })
}

/** Pone al día los circuitos ya guardados: tramo si su trazado no se cierra, su nombre bien escrito y el país si se conoce. Devuelve cuántos cambió. */
export async function reclassifyCircuits(): Promise<number> {
  let changed = 0
  for (const c of await db.circuits.toArray()) {
    if (circuitKind(c) === c.kind && tidyName(c.name) === c.name && !homeOf(c).countryCode) continue
    await saveCircuit(c) // al guardar se aplica la regla
    changed++
  }
  return changed
}

/** Borra el circuito y deja libres sus actividades: pierden `circuitId`, conservan los tiempos. */
export function deleteCircuit(id: string): Promise<void> {
  return db.transaction('rw', db.circuits, db.activities, db.laptraces, db.photos, async () => {
    const imageId = (await db.circuits.get(id))?.imageId
    if (imageId) await db.photos.delete(imageId)
    await db.laptraces.where('circuitId').equals(id).delete()
    await db.activities.where('circuitId').equals(id).modify((a) => {
      delete a.circuitId
      a.updatedAt = nextStamp(a.updatedAt)
    })
    await db.circuits.delete(id)
  })
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await db.meta.get(key))?.value as T | undefined
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value })
}

const KEEP_BEST = 3

/**
 * Guarda una vuelta con sus datos de conducción. Por coche y circuito se conservan solo las 3 mejores y la última:
 * cada una pesa unas decenas de KB y no hace falta más para compararse con tu mejor vuelta.
 */
export async function saveLapTrace(t: LapTrace): Promise<void> {
  await db.transaction('rw', db.laptraces, async () => {
    await db.laptraces.put(t)
    await pruneLapTraces(t.circuitId, t.vehicleId)
  })
}

/** Deja de un coche en un circuito las 3 mejores y la última. */
export async function pruneLapTraces(circuitId: string, vehicleId: string): Promise<void> {
  const mine = (await db.laptraces.where('circuitId').equals(circuitId).toArray()).filter((x) => x.vehicleId === vehicleId && !x.driver) // las de amigos ni cuentan ni se podan
  if (!mine.length) return
  const keep = new Set(
    [...mine].sort((a, b) => a.ms - b.ms).slice(0, KEEP_BEST).map((x) => x.id).concat([...mine].sort((a, b) => b.at - a.at)[0].id),
  )
  const drop = mine.filter((x) => !keep.has(x.id)).map((x) => x.id)
  if (drop.length) await db.laptraces.bulkDelete(drop)
}

/**
 * Borra un tiempo de la tabla: lo quita de la sesión que lo hizo (con sus sectores y su consumo) y borra su traza guardada.
 * La sesión se conserva aunque se quede sin vueltas. Devuelve cuántos tiempos quitó.
 */
export async function deleteLapTime(circuitId: string, vehicleId: string, ms: number): Promise<number> {
  return db.transaction('rw', db.activities, db.laptraces, async () => {
    let removed = 0
    for (const a of await db.activities.where('vehicleId').equals(vehicleId).toArray()) {
      const i = a.circuitId === circuitId ? (a.lapTimes?.indexOf(ms) ?? -1) : -1
      if (i < 0 || !a.lapTimes) continue
      const lapTimes = a.lapTimes.filter((_, k) => k !== i)
      const sectors = a.sectors && a.sectors.length === a.lapTimes.length ? a.sectors.filter((_, k) => k !== i) : a.sectors
      const lapFuel = a.lapFuel?.filter((_, k) => k !== i)
      // sin ninguna vuelta los campos se van: una lista vacía no es válida y la copia de seguridad no la aceptaría
      const left = lapTimes.length ? { lapTimes, sectors, lapFuel, laps: lapTimes.length } : { lapTimes: undefined, sectors: undefined, lapFuel: undefined, laps: undefined }
      await db.activities.put({ ...a, ...left, updatedAt: nextStamp(a.updatedAt) })
      removed++
      break // un solo tiempo por pulsación
    }
    const traces = (await db.laptraces.where('circuitId').equals(circuitId).toArray()).filter((t) => t.vehicleId === vehicleId && t.ms === ms)
    if (traces.length) await db.laptraces.bulkDelete(traces.map((t) => t.id))
    return removed
  })
}

/** Coche y actividad de las vueltas de los rivales, que no son de ningún coche tuyo. */
export const RIVAL = 'rival'
const RIVAL_SESSIONS = 8

/** Guarda las vueltas más rápidas de los rivales de una sesión, en lugar de las que hubiera de ella. De cada circuito quedan las últimas sesiones. */
export async function saveRivalTraces(circuitId: string, session: number, laps: LapTrace[]): Promise<void> {
  await db.transaction('rw', db.laptraces, async () => {
    const old = (await db.laptraces.where('vehicleId').equals(RIVAL).toArray()).filter((t) => t.circuitId === circuitId)
    const sessions = [...new Set([session, ...old.map((t) => t.rival?.session ?? 0)])].sort((a, b) => b - a).slice(0, RIVAL_SESSIONS)
    await db.laptraces.bulkDelete(old.filter((t) => t.rival?.session === session || !sessions.includes(t.rival?.session ?? 0)).map((t) => t.id))
    await db.laptraces.bulkPut(laps)
  })
}

export const listRivalTraces = (): Promise<LapTrace[]> => db.laptraces.where('vehicleId').equals(RIVAL).toArray()

/** Las vueltas guardadas de un circuito, de la más rápida a la más lenta; con `vehicleId`, solo de ese coche. */
export async function listLapTraces(circuitId: string, vehicleId?: string): Promise<LapTrace[]> {
  const all = await db.laptraces.where('circuitId').equals(circuitId).toArray()
  return all.filter((x) => (vehicleId ? x.vehicleId === vehicleId : !x.rival)).sort((a, b) => a.ms - b.ms)
}

/** Todas tus vueltas guardadas con datos de conducción (las de los rivales, aparte). */
export const listAllLapTraces = (): Promise<LapTrace[]> => db.laptraces.filter((t) => !t.rival).toArray()

export const MAX_SESSIONS = 2

/** Guarda la telemetría de una sesión y conserva solo las dos más recientes. */
export async function saveSession(s: TelemetrySession): Promise<void> {
  await db.transaction('rw', db.sessions, async () => {
    await db.sessions.put(s)
    await trimSessions()
  })
}

export async function trimSessions(): Promise<void> {
  const old = (await db.sessions.orderBy('startedAt').reverse().primaryKeys()).slice(MAX_SESSIONS)
  await db.sessions.bulkDelete(old)
}

export const listResults = (): Promise<Result[]> => db.results.toArray()
export const saveResult = async (r: Result): Promise<void> => { await db.results.put(r) }
export const deleteResults = (ids: string[]): Promise<void> => db.results.bulkDelete(ids)

/**
 * Borra todos los datos de la app (coches, entregas de camión, actividades, circuitos, vueltas, setups, fotos, perfil y avisos) para empezar de cero.
 * Conserva solo la clave de Groq y su modelo: es una clave tuya, no un dato de la app.
 */
export async function resetAll(): Promise<void> {
  // todas las tablas, también las que se añadan más adelante
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.filter((t) => t.name !== 'meta').map((t) => t.clear()))
    await db.meta.where('key').noneOf(['groqKey', 'groqModel']).delete()
  })
}
