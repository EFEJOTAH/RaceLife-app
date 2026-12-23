import { EVO_TRACKS } from '../circuits/evoImages'
import { gameStageImages } from '../circuits/gameImages'
import { realTrackKey } from '../circuits/realTracks'
import { gamePhotoId, getCircuit, getPhoto, getVehicle, listCircuits, listVehicles, mergeVehicles, saveGamePhoto, saveVehicle, setCircuitImage, type PhotoInput, type VehicleInput } from '../db/repo'
import type { Circuit, Vehicle } from '../domain/types'
import { cutoutToPng } from '../lib/cutout'
import { blobToPng } from '../lib/image'
import { AC_SIM, carFromId, trackName } from './ac'
import { ACR_CARS, EVO_CARS, type BundledCar } from './carImages'
import { RBR_SIM } from './rbr'
import { nameKey } from '../lib/text'

export interface CarPhotoApi {
  /** `team`: el nombre del equipo cuando `name` es el modelo (Le Mans Ultimate y rFactor 2) */
  list: (game: string) => Promise<{ id: string; name: string; team?: string }[]>
  photo: (game: string, id: string) => Promise<{ bytes: Uint8Array; mime: string } | null>
}

declare global {
  interface Window { petrolCars?: CarPhotoApi }
}

export interface PhotoDeps {
  cars?: CarPhotoApi
  load?: (file: string) => Promise<PhotoInput | undefined>
  /** Quita el fondo y encuadra; `null` deja la foto tal cual (conduciendo no se pone a calcular). */
  cut?: ((b: Blob) => Promise<PhotoInput>) | null
  /** Las de Le Mans Ultimate son WebP ya sin fondo: a PNG, que es como la app reconoce un recorte. */
  png?: (b: Blob) => Promise<PhotoInput>
}

/** Juegos cuyas fotos se leen de la carpeta del juego (app de Windows) y los que van ya sacadas dentro de la app. */
const LMU_SIM = 'Le Mans Ultimate'
const GAMES: Record<string, string> = { [AC_SIM]: 'ac', [RBR_SIM]: 'rbr', [LMU_SIM]: 'lmu' }
const BUNDLED: Record<string, ReadonlyArray<BundledCar>> = { 'Assetto Corsa Rally': ACR_CARS, 'Assetto Corsa EVO': EVO_CARS }
const api = () => (typeof window === 'undefined' ? undefined : window.petrolCars)

async function loadBundled(file: string): Promise<PhotoInput | undefined> {
  const res = await fetch(file).catch(() => undefined)
  if (!res?.ok) return undefined
  return { bytes: await res.arrayBuffer(), mime: file.endsWith('.png') ? 'image/png' : 'image/jpeg' }
}

export const canUseGamePhoto = (v: Vehicle) => !!v.simulators?.some((s) => BUNDLED[s] || (api() && GAMES[s]))

/** Juegos que llaman al coche por su equipo («AF Corse #50:LM»): el modelo sale de los resultados que guarda el propio juego. */
const TEAM_GAMES: Record<string, string> = { [LMU_SIM]: 'lmu', 'rFactor 2': 'rf2' }

/** El modelo («Ferrari 499P») de un coche que el juego da por su equipo; si no se sabe, el mismo nombre. */
export async function modelOf(car: string, sim: string, cars = api()): Promise<string> {
  if (!TEAM_GAMES[sim] || !cars) return car
  const list = await cars.list(TEAM_GAMES[sim]).catch(() => [])
  // la memoria del juego corta el modelo a 30 letras: se completa con el nombre entero
  return (list.find((c) => c.team === car) ?? (car.length > 28 ? list.find((c) => c.team && c.name.startsWith(car)) : undefined))?.name ?? car
}

/** Las fichas que se crearon por equipo pasan a ser su modelo; si el modelo ya está en el garaje, se juntan. */
export async function mergeTeamCars(cars = api()): Promise<void> {
  if (!cars) return
  for (const [sim, game] of Object.entries(TEAM_GAMES)) {
    const models = new Map((await cars.list(game).catch(() => [])).flatMap((c) => (c.team ? [[nameKey(c.team), c.name] as const] : [])))
    for (const v of await listVehicles()) {
      const name = v.type === 'virtual' && v.simulators?.includes(sim) ? models.get(nameKey(v.make + v.model)) : undefined
      if (!name || nameKey(name) === nameKey(v.make + v.model)) continue
      const same = (await listVehicles()).find((o) => o.id !== v.id && o.type === 'virtual' && nameKey(o.make + o.model) === nameKey(name))
      if (same) await mergeVehicles(v.id, same.id)
      else {
        const { photoId: _p, keyPhotoId: _k, updatedAt: _u, country: _c, ...input } = v // el país era el del equipo
        await saveVehicle({ ...input, ...carFromId(name) })
      }
    }
  }
}

/** La foto que trae el juego para ese coche del garaje, reconocido por su nombre. */
export async function findGamePhoto(v: Vehicle, { cars = api(), load = loadBundled, png = (b) => blobToPng(b, 1000) }: PhotoDeps = {}): Promise<PhotoInput | undefined> {
  for (const sim of v.simulators ?? []) {
    const bundled = BUNDLED[sim]
    if (bundled) {
      const name = nameKey(v.make + v.model)
      const hit = bundled.find((c) => c.keys.some((k) => name.includes(k)))
      const photo = hit && (await load(hit.file))
      if (photo) return photo
      continue
    }
    const game = GAMES[sim]
    if (!game || !cars) continue
    const wanted = nameKey(v.make + v.model)
    let photo: Awaited<ReturnType<CarPhotoApi['photo']>> = null
    for (const c of await cars.list(game)) { // un modelo puede tener varias decoraciones: vale la primera con foto
      if (nameKey(c.name.replace(/^ks_/i, '')) !== wanted) continue
      if ((photo = await cars.photo(game, c.id))) break
    }
    if (!photo) continue
    const bytes = new Uint8Array(photo.bytes).buffer
    return photo.mime === 'image/webp' ? png(new Blob([bytes], { type: photo.mime })) : { bytes, mime: photo.mime }
  }
  return undefined
}

const same = (a: ArrayBuffer, b: ArrayBuffer) => {
  if (a.byteLength !== b.byteLength) return false
  const y = new Uint8Array(b)
  return new Uint8Array(a).every((x, i) => x === y[i])
}

/**
 * Guarda la foto del juego (es la que sale en la Tabla de tiempos) y se la pone al coche, sin fondo y encuadrada. Sin `force` respeta la que subiste tú; cambia las bajadas de
 * internet (llevan crédito) y la del juego que se quedó sin recortar.
 */
export async function putGamePhoto(id: string, force = false, deps: PhotoDeps = {}): Promise<boolean> {
  const current = () => getVehicle(id)
  const before = await current()
  if (!before) return false
  const raw = await findGamePhoto(before, deps)
  if (!raw) return false
  const stored = before.photoId ? await getPhoto(before.photoId) : undefined
  const cut = deps.cut === undefined ? cutoutToPng : deps.cut
  // las de Rally ya vienen recortadas (PNG); si el recorte falla se deja entera y se reintenta al abrir la app
  const photo = cut && raw.mime !== 'image/png' ? await cut(new Blob([raw.bytes], { type: raw.mime })).catch(() => raw) : raw
  if (!(await current())) return false // lo has borrado mientras tanto
  await saveGamePhoto(id, photo)
  if (!force && stored && !before.photoCredit && !same(stored.bytes, raw.bytes)) return false
  if (stored && !before.photoCredit && same(stored.bytes, photo.bytes)) return force
  const v = await current()
  if (!v || v.photoId !== before.photoId) return false // ha cambiado mientras tanto
  const { photoId: _p, photoCredit: _c, keyPhotoId: _k, updatedAt: _u, ...input } = v
  await saveVehicle(input as VehicleInput, photo)
  return true
}

/** Listas de circuitos que se leen de la carpeta del juego (app de Windows); Rally y EVO van ya sacadas dentro de la app. */
const TRACK_GAMES: Record<string, string> = { [AC_SIM]: 'actracks', [RBR_SIM]: 'rbrtracks' }

export const canUseTrackPhoto = (c: Circuit) => !!c.sim && (c.sim === 'Assetto Corsa Rally' || c.sim === 'Assetto Corsa EVO' || !!(api() && (c.sim === LMU_SIM || TRACK_GAMES[c.sim])))

/** El trazado de EVO que mejor casa con el nombre; sin pista del trazado, el de Gran Premio. */
function evoTrack(name: string): string | undefined {
  const n = nameKey(name)
  const scored = EVO_TRACKS.flatMap((t) => {
    const key = t.track.find((k) => n.includes(k))
    if (!key) return []
    const rest = n.replace(key, '')
    const hits = t.layout.filter((w) => rest.includes(w)).length
    return [{ file: t.file, score: hits ? hits * 10 - (t.layout.length - hits) : t.layout[0] === 'gp' ? 1 : 0 }]
  })
  return scored.sort((a, b) => b.score - a.score)[0]?.file
}

/** La imagen que trae el juego para ese circuito, reconocido por su nombre. */
export async function findTrackPhoto(c: Circuit, { cars = api(), load = loadBundled }: PhotoDeps = {}): Promise<PhotoInput | undefined> {
  if (c.sim === 'Assetto Corsa Rally') {
    const stage = gameStageImages(c)[0]
    return stage && load(`stages/acr/${stage.file}`)
  }
  if (c.sim === 'Assetto Corsa EVO') {
    const file = evoTrack(c.name)
    return file ? load(file) : undefined
  }
  if (c.sim === LMU_SIM) {
    const file = realTrackKey(c.name)
    const card = file && (await cars?.photo('lmutracks', file))
    return card ? { bytes: new Uint8Array(card.bytes).buffer, mime: card.mime } : undefined
  }
  const game = c.sim && TRACK_GAMES[c.sim]
  if (!game || !cars) return undefined
  // AC da carpeta y trazado («ks_nurburgring/layout_gp_a») y el circuito se llama como los monta la telemetría
  const hit = (await cars.list(game)).find((t) => {
    const [track, config = ''] = game === 'actracks' ? t.name.split('/') : [t.name]
    return nameKey(trackName(track, config)) === nameKey(c.name)
  })
  const photo = hit && (await cars.photo(game, hit.id))
  return photo ? { bytes: new Uint8Array(photo.bytes).buffer, mime: photo.mime } : undefined
}

/** Pone al circuito la imagen del juego. Sin `force` solo si no tiene ninguna: las que pusiste tú se quedan. */
export async function putTrackPhoto(id: string, force = false, deps: PhotoDeps = {}): Promise<boolean> {
  const current = () => getCircuit(id)
  const before = await current()
  if (!before || (before.imageId && !force)) return false
  const photo = await findTrackPhoto(before, deps)
  if (!photo || (await current())?.imageId !== before.imageId) return false // ha cambiado mientras tanto
  await setCircuitImage(id, photo)
  return true
}

/** Al abrir la app: los coches y circuitos de simulador que aún no tengan su foto. */
export async function fillGamePhotos(deps: PhotoDeps = {}): Promise<void> {
  // un juego sin instalar no para a los demás
  for (const c of await listCircuits()) await putTrackPhoto(c.id, false, deps).catch(() => false)
  await mergeTeamCars(deps.cars).catch(console.error)
  for (const v of await listVehicles()) {
    if (v.photoId && !v.photoCredit && (await getPhoto(gamePhotoId(v.id)))?.mime === 'image/png') continue // ya la tiene, recortada
    await putGamePhoto(v.id, false, deps).catch(() => false)
  }
}
