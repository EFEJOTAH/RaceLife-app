import { beforeEach, describe, expect, test } from 'vitest'
import { OsmError, resetOsmClient, type OsmDeps } from '../osm/client'
import nominatimRaw from '../osm/fixtures/nominatim-monza.json?raw'
import type { GroqDeps } from './groq'
import { circuitToSave, searchWithAi, withoutAiLength } from './assist'

const AI = { key: 'gsk_secreta', model: 'm1' }
const circuit = { name: 'Monza GP', sim: 'Assetto Corsa', kind: 'circuit' as const }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

beforeEach(() => resetOsmClient())

/** Groq y Nominatim falsos: `places` dice qué texto de búsqueda encuentra algo. */
function setup(opts: { groq: () => Response; found: string[] }) {
  const searched: string[] = []
  let groqCalls = 0
  let clock = 0
  const groq: GroqDeps = {
    fetch: (async () => {
      groqCalls++
      return opts.groq()
    }) as typeof fetch,
  }
  const osm: OsmDeps = {
    now: () => clock,
    sleep: async (ms) => {
      clock += ms
    },
    fetch: (async (url: string) => {
      const q = new URL(url).searchParams.get('q') ?? ''
      searched.push(q)
      return opts.found.includes(q) ? new Response(nominatimRaw) : json([])
    }) as typeof fetch,
  }
  return { deps: { groq, osm }, searched, groqCalls: () => groqCalls }
}
const chat = (queries: string[], extra: object = {}) =>
  json({ choices: [{ message: { content: JSON.stringify({ queries, ...extra }) } }] })

describe('searchWithAi', () => {
  test('prueba primero el texto escrito y luego las alternativas, y se para en la primera que encuentra', async () => {
    const t = setup({ groq: () => chat(['Autodromo Nazionale Monza', 'Monza circuit'], { country: 'Italia', lengthKm: 5.793 }), found: ['Autodromo Nazionale Monza'] })
    const r = await searchWithAi('Monza GP', circuit, AI, t.deps)
    expect(t.searched).toEqual(['Monza GP', 'Autodromo Nazionale Monza'])
    expect(r.places).toHaveLength(1)
    expect(r.hints).toEqual({ queries: ['Autodromo Nazionale Monza', 'Monza circuit'], country: 'Italia', lengthKm: 5.793 })
    expect(r.aiError).toBeUndefined()
  })

  test('las alternativas repetidas (sin importar mayúsculas) no se buscan dos veces', async () => {
    const t = setup({ groq: () => chat(['monza gp', 'MONZA GP ', 'Otra']), found: ['Otra'] })
    await searchWithAi('Monza GP', circuit, AI, t.deps)
    expect(t.searched).toEqual(['Monza GP', 'Otra'])
  })

  test('si Groq falla, se busca con el texto escrito y se devuelve el aviso', async () => {
    const t = setup({ groq: () => json({}, 429), found: ['Monza GP'] })
    const r = await searchWithAi('Monza GP', circuit, AI, t.deps)
    expect(r.places).toHaveLength(1)
    expect(r.hints).toBeUndefined()
    expect(r.aiError).toBe('Se alcanzó el límite de uso gratuito de Groq. Inténtalo más tarde.')
    expect(t.searched).toEqual(['Monza GP'])
  })

  test('si Groq falla y el texto no encuentra nada, el error es el habitual de OpenStreetMap', async () => {
    const t = setup({ groq: () => json({}, 500), found: [] })
    await expect(searchWithAi('Zxqv', circuit, AI, t.deps)).rejects.toThrow('No se encontró ningún lugar con ese nombre.')
  })

  test('si Groq falla y no se encuentra nada, el error también cuenta que la IA no funcionó', async () => {
    const t = setup({ groq: () => json({}, 401), found: [] })
    const err = await searchWithAi('Zxqv', circuit, AI, t.deps).catch((e) => e)
    expect(err).toBeInstanceOf(OsmError)
    expect(err.message).toContain('No se encontró ningún lugar con ese nombre.')
    expect(err.message).toContain('La clave de Groq no es válida.')
    expect(err.message).not.toContain('gsk_secreta')
  })

  test('si ninguna alternativa encuentra nada, error de «no se encontró»', async () => {
    const t = setup({ groq: () => chat(['A', 'B']), found: [] })
    await expect(searchWithAi('Monza GP', circuit, AI, t.deps)).rejects.toThrow('No se encontró ningún lugar con ese nombre.')
    expect(t.searched).toEqual(['Monza GP', 'A', 'B'])
  })

  test('un fallo de red de OpenStreetMap corta la búsqueda en lugar de seguir probando', async () => {
    const t = setup({ groq: () => chat(['A', 'B']), found: [] })
    t.deps.osm.fetch = (async () => json({}, 503)) as typeof fetch
    const err = await searchWithAi('Monza GP', circuit, AI, t.deps).catch((e) => e)
    expect(err).toBeInstanceOf(OsmError)
    expect(err.message).toBe('El servicio de mapas no responde ahora. Inténtalo más tarde.')
  })

  test('a Groq solo le llegan el nombre y el simulador del circuito, no el texto escrito ni la clave en el cuerpo', async () => {
    let body = ''
    const t = setup({ groq: () => chat(['A']), found: ['A'] })
    t.deps.groq.fetch = (async (_u: string, init?: RequestInit) => {
      body = String(init?.body)
      return chat(['A'])
    }) as typeof fetch
    await searchWithAi('texto privado del usuario', circuit, AI, t.deps)
    expect(body).toContain('Monza GP')
    expect(body).toContain('Assetto Corsa')
    expect(body).not.toContain('texto privado del usuario')
    expect(body).not.toContain('gsk_secreta')
  })
})

describe('withoutAiLength', () => {
  const base = { id: 'c1', name: 'Monza', kind: 'circuit' as const, updatedAt: 1 }
  test('quita la longitud si es la que rellenó la IA, para que mande la medida del mapa', () => {
    expect(withoutAiLength({ ...base, lengthKm: 5.8 }, 5.8)).toEqual(base)
  })
  test('conserva la longitud si es distinta (la puso o la cambió el usuario)', () => {
    expect(withoutAiLength({ ...base, lengthKm: 5.793 }, 5.8)).toEqual({ ...base, lengthKm: 5.793 })
  })
  test('sin longitud de la IA no toca nada', () => {
    expect(withoutAiLength({ ...base, lengthKm: 5.793 }, undefined)).toEqual({ ...base, lengthKm: 5.793 })
  })
})

describe('circuitToSave', () => {
  const base = { id: 'c1', name: 'Monza', kind: 'circuit' as const, updatedAt: 1, lengthKm: 5.8 }

  test('con un trazado de OpenStreetMap, la longitud rellenada por la IA se quita para que mande la medida real', () => {
    expect(circuitToSave(base, 5.8, 'osm')).toEqual({ id: 'c1', name: 'Monza', kind: 'circuit', updatedAt: 1 })
  })

  test('con un trazado dibujado por la IA, la longitud que ya aceptaste se conserva', () => {
    expect(circuitToSave(base, 5.8, 'ai')).toEqual(base)
  })

  test('con un trazado puesto a mano, tampoco se toca la longitud', () => {
    expect(circuitToSave(base, 5.8, 'manual')).toEqual(base)
  })
})
