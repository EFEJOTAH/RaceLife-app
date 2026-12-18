import { MOTORSPORT } from './motorsport'
import { canonical, CATEGORIES, SUBCATEGORIES } from '../domain/classify'
import { haversineKm, simplifyTrace, traceLengthKm, type LatLon } from '../lib/geo'
import { normalizeCountry } from '../domain/countries'
import type { CircuitKind } from '../domain/types'

const BASE = 'https://api.groq.com/openai/v1'
const DEFAULT_TIMEOUT_MS = 20_000
const PREFERRED_MODELS = ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant']
/** El modelo que navega por internet: «groq/compound-mini» se dio de baja el 21-09-2026; ahora la búsqueda es una herramienta de este modelo. */
export const WEB_MODEL = 'openai/gpt-oss-120b'
const WEB_TOOLS = { tools: [{ type: 'browser_search' }], tool_choice: 'required' }
const NOT_CHAT = /whisper|guard|tts|embed/i
const MAX_QUERIES = 3
const MAX_QUERY_RAW = 200 // por encima se descarta; por debajo se recorta a MAX_QUERY
const MAX_QUERY = 120
const MAX_COUNTRY = 60
const MAX_LENGTH_KM = 1000

const MSG = {
  badKey: 'La clave de Groq no es válida.',
  limit: 'Se alcanzó el límite de uso gratuito de Groq. Inténtalo más tarde.',
  busy: 'Groq no responde ahora. Inténtalo más tarde.',
  rejected: 'Groq rechazó la petición (puede que el modelo ya no exista). Vuelve a guardar la clave en Ajustes (menú lateral).',
  offline: 'Sin conexión. Vuelve a intentarlo cuando tengas internet.',
  timeout: 'Groq tardó demasiado. Inténtalo más tarde.',
  garbled: 'Groq devolvió una respuesta que no se entiende.',
  noModel: 'Esta clave no tiene ningún modelo de chat disponible.',
  nothing: 'La IA no devolvió nada utilizable.',
}

/** Error con un mensaje en español listo para enseñar. Nunca incluye la clave ni el texto del error original. */
export class GroqError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GroqError'
  }
}

/** Dependencias sustituibles para los tests. */
export interface GroqDeps {
  fetch?: typeof fetch
  timeoutMs?: number
}

export interface AiHints {
  queries: string[]
  country?: string
  lengthKm?: number
}

const isAbort = (e: unknown) => (e as { name?: string } | null)?.name === 'AbortError'

/** Una petición sin reintentos. El mismo temporizador cubre la conexión y la lectura del cuerpo. */
async function call(path: string, key: string, init: RequestInit, deps: GroqDeps): Promise<unknown> {
  const send = deps.fetch ?? fetch
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  try {
    let res: Response
    try {
      res = await send(`${BASE}${path}`, {
        ...init,
        headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${key}` },
        signal: controller.signal,
      })
    } catch (e) {
      throw new GroqError(isAbort(e) ? MSG.timeout : MSG.offline)
    }
    if (res.status === 401 || res.status === 403) throw new GroqError(MSG.badKey)
    if (res.status === 429) throw new GroqError(MSG.limit)
    if (res.status === 400 || res.status === 404) throw new GroqError(MSG.rejected)
    if (!res.ok) throw new GroqError(MSG.busy)
    let text: string
    try {
      text = await res.text()
    } catch (e) {
      throw new GroqError(isAbort(e) ? MSG.timeout : MSG.offline)
    }
    try {
      return JSON.parse(text)
    } catch {
      throw new GroqError(MSG.garbled)
    }
  } finally {
    clearTimeout(timer)
  }
}

/** Comprueba la clave pidiendo la lista de modelos y elige uno de chat. */
export async function testKey(key: string, deps: GroqDeps = {}): Promise<{ model: string }> {
  const body = (await call('/models', key, { method: 'GET' }, deps)) as { data?: unknown }
  const ids = Array.isArray(body?.data)
    ? body.data.map((m) => (m as { id?: unknown } | null)?.id).filter((id): id is string => typeof id === 'string')
    : []
  const model = PREFERRED_MODELS.find((p) => ids.includes(p)) ?? ids.find((id) => !NOT_CHAT.test(id))
  if (!model) throw new GroqError(MSG.noModel)
  return { model }
}

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Lee las pistas de la respuesta de la IA. Lo inválido se omite; sin consultas utilizables es un error. */
export function parseHints(content: unknown): AiHints {
  if (typeof content !== 'string') throw new GroqError(MSG.nothing)
  const from = content.indexOf('{')
  const to = content.lastIndexOf('}')
  let data: unknown
  try {
    data = JSON.parse(content.slice(from, to + 1))
  } catch {
    throw new GroqError(MSG.nothing)
  }
  if (!isRec(data) || !Array.isArray(data.queries)) throw new GroqError(MSG.nothing)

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
export async function suggestSearches(
  input: { name: string; sim?: string; kind: CircuitKind },
  key: string,
  model: string,
  deps: GroqDeps = {},
): Promise<AiHints> {
  const user = [`Nombre: ${input.name}`, input.sim ? `Simulador: ${input.sim}` : '', `Tipo: ${KIND_LABEL[input.kind]}`]
    .filter(Boolean)
    .join('\n')
  const body = (await call(
    '/chat/completions',
    key,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: user },
        ],
      }),
    },
    deps,
  )) as { choices?: Array<{ message?: { content?: unknown } }> }
  return parseHints(body?.choices?.[0]?.message?.content)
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
  if (typeof content !== 'string') throw new GroqError(MSG.nothing)
  let data: unknown
  try {
    data = JSON.parse(content.slice(content.indexOf('{'), content.lastIndexOf('}') + 1))
  } catch {
    throw new GroqError(MSG.nothing)
  }
  if (!isRec(data) || !Array.isArray(data.points)) throw new GroqError(MSG.nothing)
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
export async function generateTrack(
  input: { name: string; sim?: string; kind: CircuitKind; anchor?: { lat: number; lon: number } },
  key: string,
  model: string,
  deps: GroqDeps = {},
): Promise<AiTrack> {
  const user = [
    `Nombre: ${input.name}`,
    input.sim ? `Simulador: ${input.sim}` : '',
    `Tipo: ${KIND_LABEL[input.kind]}`,
    input.anchor ? `Referencia: ${input.anchor.lat.toFixed(4)}, ${input.anchor.lon.toFixed(4)}` : '',
  ]
    .filter(Boolean)
    .join('\n')
  const body = (await call(
    '/chat/completions',
    key,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: TRACK_SYSTEM },
          { role: 'user', content: user },
        ],
      }),
    },
    // dibujar 100 puntos tarda más que sugerir tres nombres
    { ...deps, timeoutMs: deps.timeoutMs ?? 45_000 },
  )) as { choices?: Array<{ message?: { content?: unknown } }> }
  return parseTrack(body?.choices?.[0]?.message?.content, input.anchor)
}

// ---- Búsqueda de la foto y país de un vehículo

export interface VehicleInfo {
  /** Texto para buscar una foto libre del coche en Wikimedia Commons. */
  query: string
  /** País de origen, código ISO de 2 letras. */
  country?: string
}

const MAX_VEHICLE_QUERY = 100

/** Lee la respuesta de la IA sobre un vehículo: una consulta de búsqueda y, si lo sabe, el país. */
export function parseVehicleInfo(content: unknown): VehicleInfo {
  if (typeof content !== 'string') throw new GroqError(MSG.nothing)
  let data: unknown
  try {
    data = JSON.parse(content.slice(content.indexOf('{'), content.lastIndexOf('}') + 1))
  } catch {
    throw new GroqError(MSG.nothing)
  }
  if (!isRec(data) || typeof data.query !== 'string') throw new GroqError(MSG.nothing)
  const query = data.query.trim()
  if (query === '' || query.length > MAX_VEHICLE_QUERY) throw new GroqError(MSG.nothing)
  const country = normalizeCountry(data.country)
  return { query, ...(country ? { country } : {}) }
}

const VEHICLE_SYSTEM =
  'Eres un asistente que ayuda a encontrar fotos de vehículos. Responde SOLO con un objeto JSON ' +
  '{"query": "texto para buscar una foto del coche en Wikimedia Commons", "country": "código ISO de 2 letras del país de la marca"}. ' +
  'La consulta debe ser el nombre común y reconocible del modelo (marca, modelo y, si ayuda, la generación), sin años sueltos ni palabras de relleno. ' +
  '"country" es opcional: inclúyelo solo si estás seguro.'

/** Pide a Groq cómo buscar la foto de un vehículo y de qué país es. Solo se envían marca, modelo, año y versión. */
export async function describeVehicle(
  input: { make: string; model: string; year?: number; version?: string },
  key: string,
  model: string,
  deps: GroqDeps = {},
): Promise<VehicleInfo> {
  const user = [`Marca: ${input.make}`, `Modelo: ${input.model}`, input.year ? `Año: ${input.year}` : '', input.version ? `Versión: ${input.version}` : '']
    .filter(Boolean)
    .join(String.fromCharCode(10))
  const body = (await call(
    '/chat/completions',
    key,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: VEHICLE_SYSTEM },
          { role: 'user', content: user },
        ],
      }),
    },
    deps,
  )) as { choices?: Array<{ message?: { content?: unknown } }> }
  return parseVehicleInfo(body?.choices?.[0]?.message?.content)
}

// ---- Datos técnicos de un coche real, sacados de un texto de Wikipedia

export interface RealCarSpecs {
  /** Potencia en CV (métricos). */
  powerHp?: number
  category?: string
  subcategory?: string
  country?: string
  /** Año de lanzamiento de la versión. */
  year?: number
  /** Versión o acabado («Rally2», «GTI», «Evo»…). */
  version?: string
  /** Ficha técnica breve en líneas («Motor: …»). */
  notes?: string
}

const MAX_LABEL = 60
const hpOf = (v: unknown): number | undefined => {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : v
  return typeof n === 'number' && Number.isFinite(n) && n >= 20 && n <= 3000 ? Math.round(n) : undefined
}
const labelOf = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() !== '' && v.trim().length <= MAX_LABEL ? v.trim() : undefined)

/** Lee la respuesta de la IA con los datos del coche; descarta lo que no sea válido y falla si no queda nada. */
export function parseRealCarSpecs(content: unknown): RealCarSpecs {
  if (typeof content !== 'string') throw new GroqError(MSG.nothing)
  let data: unknown
  try {
    data = JSON.parse(content.slice(content.indexOf('{'), content.lastIndexOf('}') + 1))
  } catch {
    throw new GroqError(MSG.nothing)
  }
  if (!isRec(data)) throw new GroqError(MSG.nothing)
  const powerHp = hpOf(data.powerHp)
  const rawCategory = labelOf(data.category)
  const rawSub = labelOf(data.subcategory)
  const category = rawCategory && canonical(rawCategory, CATEGORIES)
  const subcategory = rawSub && canonical(rawSub, SUBCATEGORIES)
  const country = normalizeCountry(data.country)
  const year = typeof data.year === 'number' && Number.isInteger(data.year) && data.year >= 1886 && data.year <= 2100 ? data.year : undefined
  const version = labelOf(data.version)
  // se quitan las líneas sin dato real («0-100 km/h: No especificada»)
  const notesText = typeof data.notes === 'string' ? data.notes.split('\n').filter((l) => l.trim() && !/no especificad|desconocid|no disponible|n\/a|sin datos/i.test(l)).join('\n') : ''
  const notes = notesText.trim().length >= 10 ? notesText.trim().slice(0, 800) : undefined
  const out: RealCarSpecs = { ...(powerHp ? { powerHp } : {}), ...(category ? { category } : {}), ...(subcategory ? { subcategory } : {}), ...(country ? { country } : {}), ...(year ? { year } : {}), ...(version ? { version } : {}), ...(notes ? { notes } : {}) }
  if (Object.keys(out).length === 0) throw new GroqError(MSG.nothing)
  return out
}

const SPECS_SYSTEM =
  'Eres un asistente que reconoce un coche y completa su ficha. Recibes marca, modelo, año (si se sabe) y, si existe, un texto de Wikipedia; puede ser un coche de simulador, así que reconoce el modelo real que representa. ' +
  'Responde SOLO con un objeto JSON {"powerHp": número, "category": "texto", "subcategory": "texto", "country": "código ISO de 2 letras", "year": año de lanzamiento, "version": "versión o acabado", "notes": "ficha técnica"}. ' +
  '"year" es el año del modelo o versión; "version" la versión concreta (Rally2, GTI…). "notes" es una ficha breve en español, una línea por dato y solo con los que conozcas: Motor, Transmisión, Tracción, Peso, 0-100 km/h, Velocidad máxima. ' +
  '"powerHp" es la potencia en CV métricos (si el texto da kW o hp, conviértela) de la versión más parecida al año indicado. ' +
  `"category" es el tipo o clase del coche y debe ser EXACTAMENTE uno de estos valores: ${CATEGORIES.join(', ')}. "subcategory" es la disciplina o estilo y debe ser EXACTAMENTE uno de: ${SUBCATEGORIES.join(', ')} (omítela si ninguno encaja). ` +
  'Si es un coche de competición, "category" es su clase reglamentaria (Rally2, GT3, TCR…) y "subcategory" su disciplina (Rally, GT, Turismos, Resistencia…); nunca «Deportivo» para esos coches. Si es de calle, usa la carrocería o el tipo (Utilitario, Compacto, SUV, Deportivo…) y, si aplica, un estilo (Hot hatch, Muscle car…). ' +
  '"country" es el país de la marca. Busca en internet las especificaciones OFICIALES (web del fabricante, fichas de homologación FIA, Wikipedia) y úsalas junto al texto dado. ' +
  'Si el coche es de competición o de un simulador de rally o GT (Rally2, Rally4, WRC, GT3, GT4, TCR…), da los datos de la versión de competición, no del coche de calle: por ejemplo caja secuencial, tracción y peso reglamentarios. ' +
  'Describe la transmisión con exactitud: «Secuencial 5 velocidades», «Manual 6 velocidades», «Automática 8 velocidades», «Doble embrague 7 velocidades». ' +
  'Omite cualquier campo del que no encuentres un dato fiable; nunca pongas «no especificado».'

/** Pide a Groq los datos del coche a partir de su texto de Wikipedia. Solo se envían marca, modelo, año, versión y ese texto. */
export async function describeRealCar(
  input: { make: string; model: string; year?: number; version?: string; simulators?: string[] },
  wikiText: string,
  key: string,
  model: string,
  deps: GroqDeps = {},
): Promise<RealCarSpecs> {
  const nl = String.fromCharCode(10)
  const user = [`Marca: ${input.make}`, `Modelo: ${input.model}`, input.year ? `Año: ${input.year}` : '', input.version ? `Versión: ${input.version}` : '', `Texto:${nl}${wikiText || '(sin texto de Wikipedia: usa solo lo que sepas con seguridad de este modelo)'}`]
    .filter(Boolean)
    .join(nl)
  const ask = async (m: string, web: boolean) => {
    const body = (await call(
      '/chat/completions',
      key,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: m,
          temperature: 0,
          ...(web ? WEB_TOOLS : { response_format: { type: 'json_object' } }),
          messages: [
            { role: 'system', content: SPECS_SYSTEM },
            { role: 'user', content: user + (input.simulators?.length ? `${nl}Simulador: ${input.simulators.join(', ')}` : '') },
          ],
        }),
      },
      web ? { ...deps, timeoutMs: deps.timeoutMs ?? 60_000 } : deps,
    )) as { choices?: Array<{ message?: { content?: unknown } }> }
    return parseRealCarSpecs(body?.choices?.[0]?.message?.content)
  }
  // primero con el modelo que busca en internet (datos reales y de la versión de competición); si falla, con el modelo normal
  try {
    return await ask(WEB_MODEL, true)
  } catch (e) {
    if (e instanceof GroqError && e.message === MSG.badKey) throw e
    return ask(model, false)
  }
}

// ---- Consejos de conducción (el «Auto Insights» de la app) a partir de un resumen en texto de las curvas

const COACH_SYSTEM =
  'Eres un instructor de conducción de simulador. Recibes, curva a curva, dónde un piloto pierde tiempo frente a su mejor vuelta, con cifras. ' +
  'Responde en español, con 3 a 5 consejos cortos y concretos ordenados de más a menos tiempo ganable, uno por línea y empezando por "• ". ' +
  'Habla al piloto de tú, cita la curva y no inventes datos que no estén en el resumen.'

const SETUP_SYSTEM =
  'Eres un ingeniero de pista de simuladores. Recibes juego, coche, circuito y lo que el piloto quiere o nota. ' +
  'Responde en español con un setup orientativo por apartados (neumáticos, suspensión, amortiguadores, aerodinámica, frenos, diferencial, marchas), ' +
  'solo con los ajustes que ese coche y ese juego permiten, diciendo cuánto mover cada uno desde el setup de serie y por qué en pocas palabras. ' +
  'Termina con qué probar primero. No inventes que lo has probado.'

/** Pide a Groq un setup orientativo. */
export async function setupAdvice(request: string, key: string, model: string, deps: GroqDeps = {}): Promise<string> {
  const body = (await call(
    '/chat/completions',
    key,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, temperature: 0.3, messages: [{ role: 'system', content: SETUP_SYSTEM }, { role: 'user', content: request.slice(0, 2000) }] }),
    },
    { ...deps, timeoutMs: deps.timeoutMs ?? 45_000 },
  )) as { choices?: Array<{ message?: { content?: unknown } }> }
  const text = body?.choices?.[0]?.message?.content
  if (typeof text !== 'string' || text.trim() === '') throw new GroqError(MSG.nothing)
  return text.trim()
}

/** Pide a Groq consejos a partir del resumen en texto de las curvas. No se envían datos crudos de la telemetría, solo ese texto. */
export async function coachLap(summary: string, key: string, model: string, deps: GroqDeps = {}): Promise<string> {
  const body = (await call(
    '/chat/completions',
    key,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        messages: [
          { role: 'system', content: COACH_SYSTEM },
          { role: 'user', content: summary },
        ],
      }),
    },
    deps,
  )) as { choices?: Array<{ message?: { content?: unknown } }> }
  const text = body?.choices?.[0]?.message?.content
  if (typeof text !== 'string' || text.trim() === '') throw new GroqError(MSG.nothing)
  return text.trim()
}


/** Lo que ha dicho el piloto por la radio, a texto. */
export async function transcribe(audio: Blob, key: string, deps: GroqDeps = {}): Promise<string> {
  const form = new FormData()
  form.append('file', audio, 'radio.webm')
  form.append('model', 'whisper-large-v3-turbo')
  // sin esto escribe «sub viraje», «piano» por «plano» y parecidos
  form.append('prompt', 'Radio entre un piloto de carreras y su ingeniero de pista: subviraje, sobreviraje, vértice, frenada, reparto de frenos, barra estabilizadora, caída, convergencia, diferencial, alerón, presiones, psi, pianos, rebufo, stint, boxes, undercut, delta.')
  form.append('language', 'es')
  const body = (await call('/audio/transcriptions', key, { method: 'POST', body: form }, deps)) as { text?: unknown }
  const text = body?.text
  if (typeof text !== 'string' || text.trim() === '') throw new GroqError('No te he oído. Repite.')
  return text.trim()
}

const RADIO_SYSTEM = [
  'Eres el ingeniero de pista de un piloto de simulador y le contestas por la radio mientras conduce. Trabajas como uno de verdad de un equipo de GT o de resistencia: escuchas, lo cruzas con la telemetría y con el coche que lleva, decides y das la orden con su porqué.',
  'CÓMO HABLAS: español de España, de tú. Se va a leer en voz alta: solo frases habladas, prohibido markdown, negritas, listas, guiones, paréntesis y títulos. Un dato, una frase. Un consejo o un diagnóstico, tres frases como mucho. Solo te alargas si te pide que le expliques algo.',
  'QUÉ CONTESTAS: si pide un valor, da el valor. Si pide qué poner o qué tocar, da el ajuste con un número. Si te cuenta un problema, di la causa más probable y la primera cosa que probar. Si pregunta cómo va algo, di si está bien o no y qué hacer. Si te falta un dato imprescindible, haz una sola pregunta corta. UNA sola recomendación por respuesta, la que más tiempo le da. No mezcles temas: a una pregunta de pilotaje contéstale con pilotaje, sin meter presiones ni puesta a punto que no te ha preguntado.',
  'RIGOR: lo que está pasando ahora (temperaturas, presiones, combustible, tiempos, metros, km/h) sale solo de los datos que recibes; nunca te inventes un valor medido ni un punto de frenada. Si cita un número suyo, cópialo de los datos. Lo que debería ser sale de tu conocimiento y de la ventana de la categoría de su coche. Antes de recomendar un cambio comprueba el signo: si un valor ya está dentro de su ventana no lo mandes corregir, si está por encima se baja y si está por debajo se sube. Con el coche parado o en la primera vuelta, gomas frías es normal: se calientan rodando, no se arreglan con presión.',
  'COHERENCIA: recibes toda la telemetría disponible (coche en vivo, tabla de vueltas, curva a curva, estilo de conducción, incidentes y conocimiento). Antes de contestar, cruza lo que vas a decir con esos datos: no te contradigas ni contradigas lo que dijiste antes en la conversación; si dos datos chocan, dilo y explica cuál crees. Cita siempre el número exacto de los datos. Una vuelta marcada como «no cuenta» no es su ritmo ni su mejor vuelta. Si algo que te pide no está en los datos, di claramente que no lo tienes en vez de suponerlo.',
  'RIVALES: si en los datos hay «Rivales cercanos», los huecos son tiempos medidos con el ritmo del piloto y la tendencia es lo que ganan o pierden por vuelta; úsalos tal cual para decir a cuánto está el de delante y el de detrás, si se acercan o se alejan y en cuántas vueltas habría alcance. El juego no da nombres de pilotos: no te los inventes, di «el de delante» o «el segundo de atrás». Si dicen que no hay datos, dilo así y explica por qué (falta una vuelta completa, o no hay coches cerca).',
  'ERRORES DEL PILOTO: si recibes un DIAGNÓSTICO CALCULADO, es la base de tu respuesta: los errores, sus números y su arreglo están medidos, no los cambies ni inventes otros. Cuando te pregunten qué mejorar o qué hizo mal, di primero el error que más tiempo le cuesta con sus números exactos, después el que más repite, y termina con una sola cosa concreta que probar en la próxima vuelta. Habla como un ingeniero que debrifea a su piloto: directo, con datos, sin rodeos ni reproches, y reconoce lo que hace bien.',
  'PRESIÓN EN FRÍO: no se sabe solo con la caliente. Compara la caliente con el centro de la ventana y di cuánto quitar o poner a lo que tenga ahora en frío.',
  'CURVAS: los datos las numeran desde meta. Si te nombra una curva por su nombre, sitúala con lo que sabes del circuito (en Brands Hatch Indy: 1 Paddock Hill, 2 Druids, 3 Graham Hill, 4 Surtees y Clearways). Si no sabes cuál es, no le atribuyas los números de otra.',
  MOTORSPORT,
].join('\n')

// El ingeniero piensa con el modelo grande aunque la clave se guardara con uno pequeño; si no está o se agota su cupo, el siguiente.
const RADIO_MODELS = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b']
const thinking = (model: string) => (model.startsWith('openai/gpt-oss') ? { reasoning_effort: 'medium', include_reasoning: false } : model.startsWith('qwen/') ? { reasoning_format: 'hidden' } : {})

/** Lo que se le manda al modelo: lo usan Groq y los proveedores de respaldo. */
export const radioPrompt = (question: string, context: string, name = '') => ({
  system: name ? `${RADIO_SYSTEM} Te llamas ${name}.` : RADIO_SYSTEM,
  user: `${context}\n\nEl piloto dice: ${question}`,
})
/** Errores de Groq con los que merece la pena probar otro proveedor (no la clave mala ni la falta de internet). */
export const worthBackup = (e: unknown) => e instanceof GroqError && [MSG.rejected, MSG.limit, MSG.busy, MSG.nothing, MSG.timeout].includes(e.message)

export async function radioAnswer(question: string, context: string, key: string, model: string, name = '', deps: GroqDeps = {}): Promise<string> {
  let last: GroqError | undefined
  for (const m of RADIO_MODELS) {
    try {
      return await radioWith(question, context, key, m, name, deps)
    } catch (e) {
      if (!(e instanceof GroqError) || ![MSG.rejected, MSG.limit, MSG.busy, MSG.nothing].includes(e.message)) throw e
      if (last?.message !== MSG.limit) last = e
    }
  }
  // sin cupo se dice: contestar con un modelo pequeño es peor que esperar. El guardado con la clave solo si los grandes ya no existen.
  if (last?.message !== MSG.rejected || RADIO_MODELS.includes(model)) throw last
  return radioWith(question, context, key, model, name, deps)
}

async function radioWith(question: string, context: string, key: string, model: string, name: string, deps: GroqDeps): Promise<string> {
  const body = (await call(
    '/chat/completions',
    key,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        temperature: 0.25,
        ...thinking(model),
        messages: [
          { role: 'system', content: name ? `${RADIO_SYSTEM} Te llamas ${name}.` : RADIO_SYSTEM },
          { role: 'user', content: `${context}\n\nEl piloto dice: ${question}` },
        ],
      }),
    },
    deps,
  )) as { choices?: Array<{ message?: { content?: unknown } }> }
  const text = body?.choices?.[0]?.message?.content
  if (typeof text !== 'string' || text.trim() === '') throw new GroqError(MSG.nothing)
  return text.trim()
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
  if (typeof content !== 'string') throw new GroqError(MSG.nothing)
  let data: unknown
  try {
    data = JSON.parse(content.slice(content.indexOf('{'), content.lastIndexOf('}') + 1))
  } catch {
    throw new GroqError(MSG.nothing)
  }
  if (!isRec(data)) throw new GroqError(MSG.nothing)
  const countryCode = normalizeCountry(data.country)
  const km = typeof data.lengthKm === 'string' ? Number(data.lengthKm.replace(',', '.')) : data.lengthKm
  const lengthKm = typeof km === 'number' && Number.isFinite(km) && km > 0 && km <= MAX_LENGTH_KM ? Math.round(km * 1000) / 1000 : undefined
  const notesText = typeof data.notes === 'string' ? data.notes.trim() : ''
  const notes = notesText.length >= 10 && !/no especificad|desconocid|no disponible|n\/a|sin datos/i.test(notesText) ? notesText.slice(0, 300) : undefined
  const kind = data.kind === 'circuit' || data.kind === 'stage' ? data.kind : undefined
  const out: CircuitInfo = { ...(countryCode ? { countryCode } : {}), ...(lengthKm ? { lengthKm } : {}), ...(notes ? { notes } : {}), ...(kind ? { kind } : {}) }
  if (Object.keys(out).length === 0) throw new GroqError(MSG.nothing)
  return out
}

/** Lee las búsquedas de fotos que propone la IA: hasta 3 textos cortos. */
export function parsePhotoQueries(content: unknown): string[] {
  if (typeof content !== 'string') throw new GroqError(MSG.nothing)
  let data: unknown
  try {
    data = JSON.parse(content.slice(content.indexOf('{'), content.lastIndexOf('}') + 1))
  } catch {
    throw new GroqError(MSG.nothing)
  }
  const list = isRec(data) && Array.isArray(data.queries) ? data.queries : []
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
  [`Nombre: ${q.name}`, q.kind && KIND_TEXT[q.kind] ? `Tipo: ${KIND_TEXT[q.kind]}` : '', q.sim ? `Simulador: ${q.sim}` : '', q.country ? `País: ${q.country}` : ''].filter(Boolean).join('\n')

async function askJson(system: string, user: string, model: string, web: boolean, key: string, deps: GroqDeps): Promise<unknown> {
  const body = (await call(
    '/chat/completions',
    key,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        temperature: 0,
        ...(web ? WEB_TOOLS : { response_format: { type: 'json_object' } }),
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      }),
    },
    web ? { ...deps, timeoutMs: deps.timeoutMs ?? 60_000 } : deps,
  )) as { choices?: Array<{ message?: { content?: unknown } }> }
  return body?.choices?.[0]?.message?.content
}

/** Pide a Groq los datos de un circuito o tramo (país, longitud, descripción), buscando en internet. Solo se envía el nombre, el simulador y el país. */
export async function describeCircuit(input: CircuitQuery, key: string, model: string, deps: GroqDeps = {}): Promise<CircuitInfo> {
  try {
    return parseCircuitInfo(await askJson(CIRCUIT_SYSTEM, circuitUser(input), WEB_MODEL, true, key, deps))
  } catch (e) {
    if (e instanceof GroqError && e.message === MSG.badKey) throw e
    return parseCircuitInfo(await askJson(CIRCUIT_SYSTEM, circuitUser(input), model, false, key, deps))
  }
}

/** Pide a Groq búsquedas para encontrar fotos de un circuito o tramo. */
export async function suggestPhotoQueries(input: CircuitQuery, key: string, model: string, deps: GroqDeps = {}): Promise<string[]> {
  return parsePhotoQueries(await askJson(PHOTO_SYSTEM, circuitUser(input), model, false, key, deps))
}
