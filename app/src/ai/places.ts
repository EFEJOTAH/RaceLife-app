// Lo que se le pregunta a la IA sobre circuitos y tramos: cómo buscarlos, sus datos, sus fotos y un trazado aproximado.
import { normalizeCountry } from '../domain/countries'
import type { CircuitKind } from '../domain/types'
import { haversineKm, simplifyTrace, traceLengthKm, type LatLon } from '../lib/geo'
import { askWeb, chat, GroqError, lines, MSG, NO_DATA, readJson, type GroqDeps } from './groq'

const MAX_QUERIES = 3
const MAX_QUERY_RAW = 200 // por encima se descarta; por debajo se recorta a MAX_QUERY
const MAX_QUERY = 120
const MAX_COUNTRY = 60
const MAX_LENGTH_KM = 1000

export interface AiHints {
  queries: string[]
  country?: string
  lengthKm?: number
}

/** Lee las pistas de la respuesta de la IA. Lo inválido se omite; sin consultas utilizables es un error. */
export function parseHints(content: unknown): AiHints {
  const data = readJson(content)
  if (!Array.isArray(data.queries)) throw new GroqError(MSG.nothing)

  const queries = data.queries
    .filter((q): q is string => typeof q === 'string')
    .map((q) => q.trim())
    .filter((q) => q !== '' && q.length <= MAX_QUERY_RAW)
    .map((q) => q.slice(0, MAX_QUERY))
    .slice(0, MAX_QUERIES)
  if (queries.length === 0) throw new GroqError(MSG.nothing)

  const hints: AiHints = { queries }
  if (typeof data.country === 'string' && data.country.trim() !== '' && data.country.length <= MAX_COUNTRY) {
    hints.country = data.country.trim()
  }
  if (typeof data.lengthKm === 'number' && Number.isFinite(data.lengthKm) && data.lengthKm > 0 && data.lengthKm <= MAX_LENGTH_KM) {
    hints.lengthKm = data.lengthKm
  }
  return hints
}

const SYSTEM =
  'Eres un asistente que ayuda a encontrar circuitos, tramos de rally y carreteras en OpenStreetMap. ' +
  'Responde SOLO con un objeto JSON con esta forma: {"queries": [hasta 3 textos de búsqueda], "country": "país", "lengthKm": número}. ' +
  'Las consultas deben ser el nombre oficial del lugar y variantes que lo encuentren en OpenStreetMap. ' +
  '"country" y "lengthKm" son opcionales: inclúyelos solo si estás seguro. No inventes coordenadas ni puntos del mapa.'

const KIND_LABEL: Record<CircuitKind, string> = { circuit: 'circuito', stage: 'tramo', road: 'carretera' }

/** Pide a Groq búsquedas alternativas y pistas. Solo se envían el nombre, el simulador y el tipo. */
export async function suggestSearches(input: { name: string; sim?: string; kind: CircuitKind }, key: string, model: string, deps: GroqDeps = {}): Promise<AiHints> {
  const user = lines(`Nombre: ${input.name}`, input.sim && `Simulador: ${input.sim}`, `Tipo: ${KIND_LABEL[input.kind]}`)
  return parseHints(await chat({ system: SYSTEM, user, model, as: 'json' }, key, deps))
}

// ---- Trazado dibujado por la IA: una APROXIMACIÓN, no el trazado real (decisión del usuario, 2026-11-17).

export interface AiTrack {
  trace: LatLon[]
  closed: boolean
}

const MAX_TRACK_RAW = 400 // por encima, la respuesta se descarta
const MAX_TRACK_POINTS = 300
const MIN_TRACK_POINTS = 20
const MAX_ANCHOR_KM = 25
const MIN_SPREAD_KM = 0.15
const MAX_TRACK_KM = 300
const CLOSE_KM = 0.3 // meta y último punto a menos de esto: se cierra el bucle

const MSG_TRACK = {
  unknown: 'La IA no conoce este trazado.',
  few: 'La IA devolvió muy pocos puntos para dibujar el trazado.',
  long: 'La IA devolvió un trazado demasiado largo para aceptarlo.',
  far: 'El trazado que dibujó la IA queda demasiado lejos del lugar elegido.',
  small: 'El trazado que dibujó la IA es demasiado pequeño para ser real.',
  huge: 'El trazado que dibujó la IA es demasiado grande para ser real.',
}

const validLatLon = (p: unknown): p is LatLon =>
  Array.isArray(p) &&
  p.length === 2 &&
  typeof p[0] === 'number' &&
  typeof p[1] === 'number' &&
  Number.isFinite(p[0]) &&
  Number.isFinite(p[1]) &&
  Math.abs(p[0]) <= 90 &&
  Math.abs(p[1]) <= 180

/** Lee y valida el trazado que devuelve la IA. Lo inválido se descarta; si no sale un trazado creíble, error. */
export function parseTrack(content: unknown, anchor?: { lat: number; lon: number }): AiTrack {
  const data = readJson(content)
  if (!Array.isArray(data.points)) throw new GroqError(MSG.nothing)
  if (data.points.length === 0) throw new GroqError(MSG_TRACK.unknown)
  if (data.points.length > MAX_TRACK_RAW) throw new GroqError(MSG_TRACK.long)

  const pts: LatLon[] = []
  for (const p of data.points) {
    if (!validLatLon(p)) continue
    const q: LatLon = [Number(p[0].toFixed(6)), Number(p[1].toFixed(6))]
    const last = pts[pts.length - 1]
    if (!last || last[0] !== q[0] || last[1] !== q[1]) pts.push(q)
  }
  if (pts.length < MIN_TRACK_POINTS) throw new GroqError(MSG_TRACK.few)

  if (anchor && pts.some((p) => haversineKm(p, [anchor.lat, anchor.lon]) > MAX_ANCHOR_KM)) throw new GroqError(MSG_TRACK.far)

  const lats = pts.map((p) => p[0])
  const lons = pts.map((p) => p[1])
  const diag = haversineKm([Math.min(...lats), Math.min(...lons)], [Math.max(...lats), Math.max(...lons)])
  if (diag < MIN_SPREAD_KM) throw new GroqError(MSG_TRACK.small)
  if (traceLengthKm(pts) > MAX_TRACK_KM) throw new GroqError(MSG_TRACK.huge)

  const closed = haversineKm(pts[0], pts[pts.length - 1]) < CLOSE_KM
  if (closed) pts.push([pts[0][0], pts[0][1]])
  const trace = pts.length > MAX_TRACK_POINTS ? simplifyTrace(pts, MAX_TRACK_POINTS) : pts
  return { trace, closed }
}

const TRACK_SYSTEM =
  'Eres un asistente que dibuja de memoria el contorno aproximado de un circuito, tramo de rally o carretera. ' +
  'Responde SOLO con un objeto JSON {"points": [[latitud, longitud], ...]} con entre 40 y 120 puntos que sigan el trazado, ' +
  'empezando en la línea de meta y, si es un circuito, volviendo a ella. Si te dan una referencia de latitud y longitud, ' +
  'los puntos deben estar cerca de ella. Si NO conoces el trazado real, responde {"points": []}: no inventes.'

/** Pide a Groq un contorno aproximado del trazado. Solo se envían nombre, simulador, tipo y la referencia del lugar. */
export async function generateTrack(input: { name: string; sim?: string; kind: CircuitKind; anchor?: { lat: number; lon: number } }, key: string, model: string, deps: GroqDeps = {}): Promise<AiTrack> {
  const at = input.anchor
  const user = lines(`Nombre: ${input.name}`, input.sim && `Simulador: ${input.sim}`, `Tipo: ${KIND_LABEL[input.kind]}`, at && `Referencia: ${at.lat.toFixed(4)}, ${at.lon.toFixed(4)}`)
  // dibujar 100 puntos tarda más que sugerir tres nombres
  return parseTrack(await chat({ system: TRACK_SYSTEM, user, model, as: 'json', timeoutMs: 45_000 }, key, deps), at)
}

// ---- Datos de un circuito o tramo y búsqueda de sus fotos

export interface CircuitInfo {
  /** Código ISO de 2 letras del país donde está (de ahí sale la bandera). */
  countryCode?: string
  lengthKm?: number
  /** Una o dos frases: dónde está, tipo de firma, rasgos. */
  notes?: string
  kind?: 'circuit' | 'stage'
}

/** Lee la respuesta de la IA con los datos del circuito; descarta lo que no sea válido y falla si no queda nada. */
export function parseCircuitInfo(content: unknown): CircuitInfo {
  const data = readJson(content)
  const countryCode = normalizeCountry(data.country)
  const km = typeof data.lengthKm === 'string' ? Number(data.lengthKm.replace(',', '.')) : data.lengthKm
  const lengthKm = typeof km === 'number' && Number.isFinite(km) && km > 0 && km <= MAX_LENGTH_KM ? Math.round(km * 1000) / 1000 : undefined
  const notesText = typeof data.notes === 'string' ? data.notes.trim() : ''
  const notes = notesText.length >= 10 && !NO_DATA.test(notesText) ? notesText.slice(0, 300) : undefined
  const kind = data.kind === 'circuit' || data.kind === 'stage' ? data.kind : undefined
  const out: CircuitInfo = { ...(countryCode ? { countryCode } : {}), ...(lengthKm ? { lengthKm } : {}), ...(notes ? { notes } : {}), ...(kind ? { kind } : {}) }
  if (Object.keys(out).length === 0) throw new GroqError(MSG.nothing)
  return out
}

/** Lee las búsquedas de fotos que propone la IA: hasta 3 textos cortos. */
export function parsePhotoQueries(content: unknown): string[] {
  const data = readJson(content)
  const list = Array.isArray(data.queries) ? data.queries : []
  const queries = [...new Set(list.filter((q): q is string => typeof q === 'string').map((q) => q.trim()).filter((q) => q.length >= 3 && q.length <= 100))].slice(0, 3)
  if (queries.length === 0) throw new GroqError(MSG.nothing)
  return queries
}

const CIRCUIT_SYSTEM =
  'Eres un asistente que identifica un circuito o un tramo de rally (de la vida real o de un simulador) y da sus datos. Recibes su nombre, el simulador y a veces el país. ' +
  'Responde SOLO con un objeto JSON {"country": "código ISO de 2 letras del país donde está", "lengthKm": número en kilómetros (longitud real del circuito o del tramo), "notes": "una o dos frases en español: dónde está (región o localidad), tipo de firma y rasgos", "kind": "circuit" o "stage"}. ' +
  'Busca en internet los datos reales. Si el nombre es de un tramo de un simulador (p. ej. Assetto Corsa Rally), da los del lugar real que representa. Omite lo que no encuentres con fiabilidad; nunca pongas «no especificado».'

const PHOTO_SYSTEM =
  'Propones búsquedas de fotos en internet para un circuito o un tramo de rally. Recibes su nombre, el tipo, el simulador y a veces el país. ' +
  'Responde SOLO con JSON {"queries": ["búsqueda 1", "búsqueda 2", "búsqueda 3"]}: tres búsquedas cortas (en inglés o en el idioma del lugar), de la más a la menos concreta. ' +
  'Las fotos deben ser del PROPIO tramo o circuito en uso (coches de rally corriendo en el tramo, la carretera del tramo, la pista, el trazado, tribunas, boxes), nunca del pueblo, de monumentos ni de paisajes sin relación con la carrera: ' +
  'cada búsqueda lleva siempre palabras como rally stage, WRC, circuit, racing o track junto al nombre del lugar real. ' +
  'Si el nombre parece de un tramo que solo existe en un simulador (casi no habrá fotos reales de él), la primera búsqueda lleva el nombre del tramo y las otras dos son del rallye o de la prueba real de esa región o país ' +
  '(por ejemplo «Rallye d\'Alsace WRC», «Wales Rally GB», «Rally Finland»), escritas como se llama allí la prueba, para encontrar fotos reales de coches de rally en esa zona. ' +
  'NUNCA incluyas el nombre de un videojuego o simulador ni palabras como gameplay o onboard: se quieren fotos reales de carreras, no capturas de juegos ni vídeos.'

type CircuitQuery = { name: string; sim?: string; country?: string; kind?: string }
const KIND_TEXT: Record<string, string> = { stage: 'tramo de rally', circuit: 'circuito de carreras', road: 'carretera' }
const circuitUser = (q: CircuitQuery) =>
  lines(`Nombre: ${q.name}`, q.kind && KIND_TEXT[q.kind] && `Tipo: ${KIND_TEXT[q.kind]}`, q.sim && `Simulador: ${q.sim}`, q.country && `País: ${q.country}`)

/** Pide a Groq los datos de un circuito o tramo (país, longitud, descripción), buscando en internet. Solo se envía el nombre, el simulador y el país. */
export const describeCircuit = (input: CircuitQuery, key: string, model: string, deps: GroqDeps = {}): Promise<CircuitInfo> =>
  askWeb({ system: CIRCUIT_SYSTEM, user: circuitUser(input), model }, parseCircuitInfo, key, deps)

/** Pide a Groq búsquedas para encontrar fotos de un circuito o tramo. */
export const suggestPhotoQueries = async (input: CircuitQuery, key: string, model: string, deps: GroqDeps = {}): Promise<string[]> =>
  parsePhotoQueries(await chat({ system: PHOTO_SYSTEM, user: circuitUser(input), model, as: 'json' }, key, deps))
