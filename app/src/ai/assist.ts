import type { CircuitKind } from '../domain/types'
import { MSG, OsmError, searchPlaces, type OsmDeps } from '../osm/client'
import type { Place } from '../osm/types'
import { GroqError, type GroqDeps } from './groq'
import { suggestSearches, type AiHints } from './places'

export interface AssistResult {
  places: Place[]
  /** Pistas de la IA (país, longitud, alternativas), o undefined si Groq falló. */
  hints?: AiHints
  /** Mensaje en español si Groq falló: la búsqueda siguió sin su ayuda. */
  aiError?: string
}

/**
 * Busca lugares con la ayuda de la IA: pide alternativas a Groq (solo nombre, simulador y tipo del circuito) y prueba
 * en orden el texto escrito y esas alternativas hasta que una encuentre algo. La IA solo aporta texto de búsqueda.
 * Si Groq falla, se busca igualmente con el texto escrito. Un fallo de OpenStreetMap que no sea «sin resultados»
 * corta la búsqueda (no tiene sentido seguir probando con la red caída).
 */
export async function searchWithAi(
  typed: string,
  circuit: { name: string; sim?: string; kind: CircuitKind },
  ai: { key: string; model: string },
  deps: { groq?: GroqDeps; osm?: OsmDeps } = {},
): Promise<AssistResult> {
  let hints: AiHints | undefined
  let aiError: string | undefined
  try {
    hints = await suggestSearches({ name: circuit.name, sim: circuit.sim, kind: circuit.kind }, ai.key, ai.model, deps.groq)
  } catch (e) {
    if (!(e instanceof GroqError)) throw e
    aiError = e.message
  }

  const seen = new Set<string>()
  const queries = [typed, ...(hints?.queries ?? [])].filter((q) => {
    const k = q.trim().toLowerCase()
    if (!k || seen.has(k)) return false
    seen.add(k)
    return true
  })

  let last: OsmError | undefined
  for (const q of queries) {
    try {
      const places = await searchPlaces(q, deps.osm, false)
      return { places, ...(hints ? { hints } : {}), ...(aiError ? { aiError } : {}) }
    } catch (e) {
      if (!(e instanceof OsmError) || e.message !== MSG.noPlace) throw e
      last = e
    }
  }
  // Si la IA también falló, el usuario debe saberlo: es el caso en el que más la necesitaba.
  const base = last?.message ?? MSG.noPlace
  throw new OsmError(aiError ? `${base} La ayuda de IA no funcionó: ${aiError}` : base)
}

/**
 * El circuito que se guarda junto con el trazado: con un trazado de OpenStreetMap se quita la longitud que rellenó la IA
 * (manda la medida real); con uno dibujado por la IA se deja tal cual, porque el dibujo no trae longitud fiable.
 */
export function circuitToSave<T extends { lengthKm?: number }>(circuit: T, aiLength: number | undefined, source: 'osm' | 'ai' | 'manual'): T {
  return source === 'osm' ? withoutAiLength(circuit, aiLength) : circuit
}

/**
 * Antes de guardar el mapa: si la longitud del circuito es la que rellenó la IA en esta sesión, se quita para que
 * mande la medida real del trazado (si no, una longitud supuesta taparía la medida de OpenStreetMap).
 */
export function withoutAiLength<T extends { lengthKm?: number }>(circuit: T, aiLength: number | undefined): T {
  if (aiLength === undefined || circuit.lengthKm !== aiLength) return circuit
  const { lengthKm: _drop, ...rest } = circuit
  return rest as T
}
