// Lo que se le pregunta a la IA sobre coches: cómo buscar su foto y su ficha técnica.
import { canonical, CATEGORIES, SUBCATEGORIES } from '../domain/classify'
import { normalizeCountry } from '../domain/countries'
import { askWeb, chat, GroqError, lines, MSG, NO_DATA, readJson, type GroqDeps } from './groq'

export interface VehicleInfo {
  /** Texto para buscar una foto libre del coche en Wikimedia Commons. */
  query: string
  /** País de origen, código ISO de 2 letras. */
  country?: string
}

const MAX_VEHICLE_QUERY = 100

/** Lee la respuesta de la IA sobre un vehículo: una consulta de búsqueda y, si lo sabe, el país. */
export function parseVehicleInfo(content: unknown): VehicleInfo {
  const data = readJson(content)
  if (typeof data.query !== 'string') throw new GroqError(MSG.nothing)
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

type CarQuery = { make: string; model: string; year?: number; version?: string }
const carUser = (c: CarQuery) => lines(`Marca: ${c.make}`, `Modelo: ${c.model}`, !!c.year && `Año: ${c.year}`, c.version && `Versión: ${c.version}`)

/** Pide a Groq cómo buscar la foto de un vehículo y de qué país es. Solo se envían marca, modelo, año y versión. */
export const describeVehicle = async (input: CarQuery, key: string, model: string, deps: GroqDeps = {}): Promise<VehicleInfo> =>
  parseVehicleInfo(await chat({ system: VEHICLE_SYSTEM, user: carUser(input), model, as: 'json' }, key, deps))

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
  const data = readJson(content)
  const powerHp = hpOf(data.powerHp)
  const rawCategory = labelOf(data.category)
  const rawSub = labelOf(data.subcategory)
  const category = rawCategory && canonical(rawCategory, CATEGORIES)
  const subcategory = rawSub && canonical(rawSub, SUBCATEGORIES)
  const country = normalizeCountry(data.country)
  const year = typeof data.year === 'number' && Number.isInteger(data.year) && data.year >= 1886 && data.year <= 2100 ? data.year : undefined
  const version = labelOf(data.version)
  // se quitan las líneas sin dato real («0-100 km/h: No especificada»)
  const notesText = typeof data.notes === 'string' ? data.notes.split('\n').filter((l) => l.trim() && !NO_DATA.test(l)).join('\n') : ''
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

/** Pide a Groq los datos del coche a partir de su texto de Wikipedia. Solo se envían marca, modelo, año, versión, simulador y ese texto. */
export function describeRealCar(input: CarQuery & { simulators?: string[] }, wikiText: string, key: string, model: string, deps: GroqDeps = {}): Promise<RealCarSpecs> {
  const text = `Texto:\n${wikiText || '(sin texto de Wikipedia: usa solo lo que sepas con seguridad de este modelo)'}`
  const user = lines(carUser(input), text, !!input.simulators?.length && `Simulador: ${input.simulators.join(', ')}`)
  return askWeb({ system: SPECS_SYSTEM, user, model }, parseRealCarSpecs, key, deps)
}
