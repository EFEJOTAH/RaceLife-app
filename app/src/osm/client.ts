import type { CircuitKind } from '../domain/types'
import { parseNominatim, parseOverpassWays, pickTrace } from './parse'
import type { Place, TrackResult, Way } from './types'

const NOMINATIM = 'https://nominatim.openstreetmap.org/search'
const OVERPASS = 'https://overpass-api.de/api/interpreter'
const OSRM = 'https://router.project-osrm.org/route/v1/driving'
/** Política de Nominatim: como mucho 1 petición por segundo; se deja un margen. */
const MIN_GAP_MS = 1100
const DEFAULT_TIMEOUT_MS = 25_000
/** El Overpass público, cuando va saturado, tarda 26–38 s en contestar (medido el 2026-11-17): 25 s no bastaban. */
const OVERPASS_TIMEOUT_MS = 75_000
const MAX_BODY_CHARS = 5_000_000
const MAX_WAYS = 1500 // por encima, unir los tramos tardaría demasiado en un móvil

export const MSG = {
  emptyQuery: 'Escribe un nombre para buscar.',
  noPlace: 'No se encontró ningún lugar con ese nombre.',
  noTrace: 'No hay un trazado con ese nombre en OpenStreetMap. Puedes dejar el circuito sin mapa.',
  offline: 'Sin conexión. Vuelve a intentarlo cuando tengas internet.',
  tooMany: 'Demasiadas peticiones. Espera un minuto antes de volver a buscar.',
  busy: 'El servicio de mapas no responde ahora. Inténtalo más tarde.',
  timeout: 'La búsqueda tardó demasiado. Inténtalo más tarde.',
  garbled: 'El servicio de mapas devolvió una respuesta que no se entiende.',
  tooBig: 'La respuesta del servicio de mapas es demasiado grande.',
}

/** Error con un mensaje en español listo para enseñar al usuario. */
export class OsmError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'OsmError'
  }
}

/** Dependencias sustituibles: los tests las reemplazan para no usar la red ni esperar de verdad. */
export interface OsmDeps {
  fetch?: typeof fetch
  sleep?: (ms: number) => Promise<void>
  now?: () => number
  timeoutMs?: number
}

let lastStart = Number.NEGATIVE_INFINITY
let queue: Promise<unknown> = Promise.resolve()
const searchCache = new Map<string, Place[]>()

/** Vacía la cola y la caché. Solo para los tests. */
export function resetOsmClient(): void {
  lastStart = Number.NEGATIVE_INFINITY
  queue = Promise.resolve()
  searchCache.clear()
}

/** Cola única: garantiza ≥ 1 100 ms entre el inicio de dos peticiones cualesquiera (Nominatim u Overpass). */
function throttled<T>(deps: OsmDeps, task: () => Promise<T>): Promise<T> {
  const now = deps.now ?? Date.now
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)))
  const run = queue.then(async () => {
    const wait = lastStart + MIN_GAP_MS - now()
    if (wait > 0) await sleep(wait)
    lastStart = now()
    return task()
  })
  queue = run.catch(() => undefined) // un fallo no bloquea las peticiones siguientes
  return run
}

const isAbort = (e: unknown) => (e as { name?: string } | null)?.name === 'AbortError'

/** Una petición GET sin cabeceras propias (así el navegador no hace comprobación previa de CORS) y sin reintentos. */
async function request(url: string, deps: OsmDeps, defaultTimeoutMs = DEFAULT_TIMEOUT_MS): Promise<unknown> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new OsmError(MSG.offline)
  const send = deps.fetch ?? fetch
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? defaultTimeoutMs)
  try {
    let res: Response
    try {
      res = await send(url, { signal: controller.signal })
    } catch (e) {
      throw new OsmError(isAbort(e) ? MSG.timeout : MSG.offline)
    }
    if (res.status === 429) throw new OsmError(MSG.tooMany)
    if (!res.ok) throw new OsmError(MSG.busy)

    let body: string
    try {
      body = await res.text()
    } catch (e) {
      throw new OsmError(isAbort(e) ? MSG.timeout : MSG.offline)
    }
    if (body.length > MAX_BODY_CHARS) throw new OsmError(MSG.tooBig)
    try {
      return JSON.parse(body)
    } catch {
      throw new OsmError(MSG.garbled)
    }
  } finally {
    clearTimeout(timer)
  }
}

const MAX_ATTEMPTS = 3
const BBOX_MIN_DEG = 0.01 // ≈ 1 km: por debajo es un punto (el propio circuito)
const BBOX_MAX_DEG = 0.5 // ≈ 55 km: por encima es una región

/**
 * Busca lugares por nombre en Nominatim. Nominatim exige que casen todas las palabras («Monza GP Italia» no da nada
 * aunque «Monza» sí), así que, si `loose`, se prueba quitando palabras del final (como mucho 3 peticiones en total).
 * La misma búsqueda se guarda en memoria durante la sesión.
 */
export async function searchPlaces(query: string, deps: OsmDeps = {}, loose = true): Promise<Place[]> {
  const q = query.trim()
  if (!q) throw new OsmError(MSG.emptyQuery)
  const key = q.toLowerCase()
  const cached = searchCache.get(key)
  if (cached) return [...cached]

  const words = q.split(/\s+/)
  const attempts = loose ? Math.min(MAX_ATTEMPTS, words.length) : 1
  const found = new Map<string, Place>()
  for (let i = 0; i < attempts; i++) {
    const text = words.slice(0, words.length - i).join(' ')
    const url = `${NOMINATIM}?q=${encodeURIComponent(text)}&format=jsonv2&limit=5`
    for (const p of parseNominatim(await throttled(deps, () => request(url, deps)))) if (!found.has(p.id)) found.set(p.id, p)
    if (found.size > 0 && i === 0) break // el texto completo ya encontró algo: no hace falta más
  }
  if (found.size > 0) {
    // calles, gasolineras y similares detrás de zonas y recintos (el sort de JS es estable)
    const rank = (p: Place) => (/^(highway|amenity|shop|building)\//.test(p.kind) ? 1 : 0)
    const places = [...found.values()].sort((x, y) => rank(x) - rank(y))
    searchCache.set(key, places)
    return [...places]
  }
  throw new OsmError(MSG.noPlace)
}

/** Número con hasta 6 decimales y sin ceros de relleno (45.569056, no 45.56905600000001). */
const fix = (n: number) => String(Number(n.toFixed(6)))

/** Escapa un nombre para usarlo en `["name"~"^…$",i]`: primero para la expresión regular y luego para el texto de Overpass. */
function escapeName(name: string): string {
  return name
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&') // regex
    .replace(/\\/g, '\\\\') // texto de Overpass: la barra se duplica
    .replace(/"/g, '\\"') // …y las comillas
}

/** Consulta de Overpass: circuitos por etiqueta raceway cerca del lugar; tramos y carreteras por nombre de vía. */
export function buildTrackQuery(place: Place, kind: CircuitKind, name: string): string {
  const head = '[out:json][timeout:25];'
  if (kind === 'circuit') {
    // Un lugar grande (una ciudad) tiene su punto central lejos del circuito: se usa su rectángulo. Uno enorme
    // (país, región) traería miles de tramos: ahí vuelve el radio.
    const span = place.bbox ? Math.max(place.bbox[2] - place.bbox[0], place.bbox[3] - place.bbox[1]) : 0
    if (place.bbox && span > BBOX_MIN_DEG && span <= BBOX_MAX_DEG) {
      const [s, w, n, e] = place.bbox
      return `${head}way["highway"="raceway"](${fix(s)},${fix(w)},${fix(n)},${fix(e)});out geom;`
    }
    return `${head}way["highway"="raceway"](around:2500,${place.lat},${place.lon});out geom;`
  }
  const [s, w, n, e] = place.bbox
    ? [place.bbox[0] - 0.05, place.bbox[1] - 0.05, place.bbox[2] + 0.05, place.bbox[3] + 0.05]
    : [place.lat - 0.1, place.lon - 0.1, place.lat + 0.1, place.lon + 0.1]
  return `${head}way["highway"]["name"~"^${escapeName(name)}$",i](${fix(s)},${fix(w)},${fix(n)},${fix(e)});out geom;`
}

/** Todas las calzadas por las que puede ir un coche dentro de [sur, oeste, norte, este], para montar tramos. */
export async function fetchRoads([s, w, n, e]: [number, number, number, number], deps: OsmDeps = {}): Promise<Way[]> {
  const query = `[out:json][timeout:60];way["highway"]["highway"!~"^(footway|steps|pedestrian|platform|corridor|elevator|proposed|construction|bridleway|cycleway)$"](${fix(s)},${fix(w)},${fix(n)},${fix(e)});out geom;`
  return parseOverpassWays(await overpass(query, deps))
}

/** Una consulta cualquiera a Overpass, en la misma cola que las demás peticiones. */
export function overpass(query: string, deps: OsmDeps = {}): Promise<unknown> {
  const ask = () => throttled(deps, () => request(`${OVERPASS}?data=${encodeURIComponent(query)}`, deps, OVERPASS_TIMEOUT_MS))
  // el Overpass público rechaza a ratos cuando va cargado: un segundo intento suele entrar
  return ask().catch((e) => (e instanceof OsmError && e.message === MSG.busy ? ask() : Promise.reject(e)))
}

/** Reserva para Tramos cuando Overpass no contesta: la ruta en coche ya calculada (mismo mapa, otro servidor). No dice el firme. */
export async function fetchRoute(through: [number, number][], deps: OsmDeps = {}): Promise<[number, number][]> {
  const path = through.map(([lat, lon]) => `${fix(lon)},${fix(lat)}`).join(';')
  const data = await throttled(deps, () => request(`${OSRM}/${path}?overview=full&geometries=geojson`, deps))
  const line = (data as { routes?: { geometry?: { coordinates?: unknown } }[] } | null)?.routes?.[0]?.geometry?.coordinates
  if (!Array.isArray(line) || line.length < 2 || !line.every((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))) throw new OsmError(MSG.garbled)
  return (line as [number, number][]).map(([lon, lat]) => [lat, lon])
}

/** Pide el trazado del lugar elegido a Overpass. Una sola petición, sin reintentos. */
export async function fetchTrack(
  place: Place,
  kind: CircuitKind,
  name: string,
  deps: OsmDeps = {},
): Promise<TrackResult> {
  const url = `${OVERPASS}?data=${encodeURIComponent(buildTrackQuery(place, kind, name))}`
  const ways = parseOverpassWays(await throttled(deps, () => request(url, deps, OVERPASS_TIMEOUT_MS)))
  if (ways.length > MAX_WAYS) throw new OsmError(MSG.tooBig)
  const result = pickTrace(ways, kind)
  if (!result) throw new OsmError(MSG.noTrace)
  return result
}
