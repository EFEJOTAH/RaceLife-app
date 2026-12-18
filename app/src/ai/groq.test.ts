import { afterEach, describe, expect, test, vi } from 'vitest'
import { GroqError, parseHints, suggestSearches, testKey, type GroqDeps } from './groq'

const KEY = 'sk-secreta-123'
const BASE = 'https://api.groq.com/openai/v1'
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const chat = (content: string) => json({ choices: [{ message: { content } }] })

type Call = { url: string; init?: RequestInit }
function harness(respond: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const calls: Call[] = []
  const deps: GroqDeps = {
    fetch: (async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init })
      return respond(String(url), init)
    }) as typeof fetch,
  }
  return { deps, calls }
}

afterEach(() => vi.restoreAllMocks())

describe('testKey', () => {
  test('pide la lista de modelos con la clave y elige el preferido', async () => {
    const { deps, calls } = harness(() =>
      json({ data: [{ id: 'whisper-large-v3' }, { id: 'llama-3.1-8b-instant' }, { id: 'llama-3.3-70b-versatile' }] }),
    )
    expect(await testKey('abc', deps)).toEqual({ model: 'llama-3.3-70b-versatile' })
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe(`${BASE}/models`)
    expect((calls[0].init?.headers as Record<string, string>).Authorization).toBe('Bearer abc')
  })

  test('sin los preferidos elige el primero que no es whisper, guard, tts ni embed', async () => {
    const { deps } = harness(() =>
      json({ data: [{ id: 'whisper-large-v3' }, { id: 'llama-guard-4' }, { id: 'playai-tts' }, { id: 'otro-modelo' }] }),
    )
    expect(await testKey('abc', deps)).toEqual({ model: 'otro-modelo' })
  })

  test('una lista vacía es un error', async () => {
    const { deps } = harness(() => json({ data: [] }))
    await expect(testKey('abc', deps)).rejects.toBeInstanceOf(GroqError)
  })
})

describe('suggestSearches', () => {
  test('envía un solo POST con el nombre y el simulador, y sin la clave en el cuerpo', async () => {
    const { deps, calls } = harness(() => chat('{"queries":["Monza"]}'))
    await suggestSearches({ name: 'Monza GP', sim: 'Assetto Corsa', kind: 'circuit' }, KEY, 'm1', deps)
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe(`${BASE}/chat/completions`)
    expect(calls[0].init?.method).toBe('POST')
    const body = JSON.parse(String(calls[0].init?.body))
    expect(body.model).toBe('m1')
    expect(body.temperature).toBe(0)
    expect(body.response_format).toEqual({ type: 'json_object' })
    expect(body.messages).toHaveLength(2)
    const text = JSON.stringify(body)
    expect(text).toContain('Monza GP')
    expect(text).toContain('Assetto Corsa')
    expect(text).not.toContain(KEY)
  })

  test('devuelve las pistas leídas de la respuesta', async () => {
    const { deps } = harness(() => chat('{"queries":["Autodromo Nazionale Monza"],"country":"Italia","lengthKm":5.793}'))
    expect(await suggestSearches({ name: 'Monza', kind: 'circuit' }, KEY, 'm1', deps)).toEqual({
      queries: ['Autodromo Nazionale Monza'],
      country: 'Italia',
      lengthKm: 5.793,
    })
  })
})

describe('parseHints', () => {
  test('lee consultas, país y longitud', () => {
    expect(parseHints('{"queries":["A","B"],"country":"Italia","lengthKm":5.793}')).toEqual({
      queries: ['A', 'B'],
      country: 'Italia',
      lengthKm: 5.793,
    })
  })

  test('extrae el JSON aunque venga con texto alrededor', () => {
    expect(parseHints('Aquí tienes:\n```json\n{"queries":["Monza"]}\n```')).toEqual({ queries: ['Monza'] })
  })

  test('máximo 3 consultas; se descartan las enormes, vacías o que no son texto', () => {
    const many = JSON.stringify({ queries: Array.from({ length: 50 }, (_, i) => `q${i}`) })
    expect(parseHints(many).queries).toEqual(['q0', 'q1', 'q2'])
    const mixed = JSON.stringify({ queries: ['x'.repeat(5000), '', '   ', 7, null, 'bueno'] })
    expect(parseHints(mixed).queries).toEqual(['bueno'])
  })

  test('una consulta larga pero razonable se recorta a 120 caracteres', () => {
    expect(parseHints(JSON.stringify({ queries: ['y'.repeat(150)] })).queries[0]).toHaveLength(120)
  })

  test.each([
    ['negativa', -1],
    ['cero', 0],
    ['texto', '5'],
    ['enorme', 1001],
  ])('lengthKm %s se omite', (_n, v) => {
    expect(parseHints(JSON.stringify({ queries: ['a'], lengthKm: v })).lengthKm).toBeUndefined()
  })

  test('country que no es texto o es demasiado largo se omite', () => {
    expect(parseHints(JSON.stringify({ queries: ['a'], country: 5 })).country).toBeUndefined()
    expect(parseHints(JSON.stringify({ queries: ['a'], country: 'p'.repeat(61) })).country).toBeUndefined()
  })

  test.each([
    ['no es JSON', 'hola'],
    ['es null', 'null'],
    ['es un array', '[1]'],
    ['no trae consultas', '{"country":"Italia"}'],
    ['trae consultas vacías', '{"queries":[]}'],
    ['no es texto', 42],
  ])('contenido que %s → error claro', (_n, content) => {
    expect(() => parseHints(content)).toThrow('La IA no devolvió nada utilizable.')
  })
})

describe('errores', () => {
  const cases: Array<[string, () => Response, string]> = [
    ['401', () => json({ error: {} }, 401), 'La clave de Groq no es válida.'],
    ['429', () => json({ error: {} }, 429), 'Se alcanzó el límite de uso gratuito de Groq. Inténtalo más tarde.'],
    ['500', () => json({ error: {} }, 500), 'Groq no responde ahora. Inténtalo más tarde.'],
    ['400', () => json({ error: {} }, 400), 'Groq rechazó la petición (puede que el modelo ya no exista). Vuelve a guardar la clave en Ajustes (menú lateral).'],
    ['404', () => json({ error: {} }, 404), 'Groq rechazó la petición (puede que el modelo ya no exista). Vuelve a guardar la clave en Ajustes (menú lateral).'],
  ]

  test.each(cases)('HTTP %s da su mensaje y no incluye la clave', async (_s, respond, message) => {
    const { deps } = harness(respond)
    const err = await suggestSearches({ name: 'x', kind: 'circuit' }, KEY, 'm', deps).catch((e) => e)
    expect(err).toBeInstanceOf(GroqError)
    expect(err.message).toBe(message)
    expect(err.message).not.toContain(KEY)
    const err2 = await testKey(KEY, deps).catch((e) => e)
    expect(err2.message).toBe(message)
  })

  test('sin conexión', async () => {
    const { deps } = harness(() => {
      throw new TypeError(`Failed to fetch ${KEY}`)
    })
    const err = await testKey(KEY, deps).catch((e) => e)
    expect(err.message).toBe('Sin conexión. Vuelve a intentarlo cuando tengas internet.')
    expect(err.message).not.toContain(KEY)
  })

  test('tiempo agotado, también si el cuerpo no termina de llegar', async () => {
    const abortError = () => Object.assign(new Error('abort'), { name: 'AbortError' })
    const hang: GroqDeps = {
      timeoutMs: 20,
      fetch: ((_u: string, init?: RequestInit) =>
        new Promise((_res, rej) => {
          init?.signal?.addEventListener('abort', () => rej(abortError()))
        })) as typeof fetch,
    }
    const err = await testKey(KEY, hang).catch((e) => e)
    expect(err.message).toBe('Groq tardó demasiado. Inténtalo más tarde.')

    const slowBody: GroqDeps = {
      timeoutMs: 20,
      fetch: ((_u: string, init?: RequestInit) => {
        const body = new ReadableStream({
          start(c) {
            init?.signal?.addEventListener('abort', () => c.error(abortError()))
          },
        })
        return Promise.resolve(new Response(body, { status: 200 }))
      }) as typeof fetch,
    }
    const err2 = await testKey(KEY, slowBody).catch((e) => e)
    expect(err2.message).toBe('Groq tardó demasiado. Inténtalo más tarde.')
  })

  test('una respuesta que no es JSON es un error claro', async () => {
    const { deps } = harness(() => new Response('<html>', { status: 200 }))
    await expect(testKey(KEY, deps)).rejects.toBeInstanceOf(GroqError)
  })

  test('no escribe nada en la consola', async () => {
    const spies = (['log', 'warn', 'error', 'info', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    )
    await testKey(KEY, harness(() => json({}, 401)).deps).catch(() => {})
    await suggestSearches({ name: 'x', kind: 'circuit' }, KEY, 'm', harness(() => chat('basura')).deps).catch(() => {})
    for (const s of spies) expect(s).not.toHaveBeenCalled()
  })
})

// ---- Trazado dibujado por la IA (aproximación)
import { describeVehicle, generateTrack, parseTrack, parseVehicleInfo } from './groq'

const loop = (n = 40, lat = 45.62, lon = 9.28, r = 0.01) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 2 * Math.PI
    return [Number((lat + r * Math.sin(a)).toFixed(6)), Number((lon + 1.4 * r * Math.cos(a)).toFixed(6))]
  })
const track = (points: unknown) => JSON.stringify({ points })

describe('parseTrack', () => {
  test('lee un circuito cerrado y lo marca cerrado', () => {
    const r = parseTrack(track(loop()))
    expect(r.trace.length).toBeGreaterThanOrEqual(40)
    expect(r.closed).toBe(true)
    expect(r.trace[0]).toEqual(r.trace[r.trace.length - 1]) // se cierra repitiendo la meta
  })

  test('extrae el JSON aunque venga con texto alrededor', () => {
    expect(parseTrack('Aquí va:\n```json\n' + track(loop()) + '\n```').trace.length).toBeGreaterThan(30)
  })

  test('un trazado abierto (carretera) no se cierra', () => {
    const line = Array.from({ length: 30 }, (_, i) => [45 + i * 0.001, 9 + i * 0.0005])
    const r = parseTrack(track(line))
    expect(r.closed).toBe(false)
    expect(r.trace).toHaveLength(30)
  })

  test('sin puntos: «no conoce este trazado»', () => {
    expect(() => parseTrack(track([]))).toThrow('La IA no conoce este trazado.')
  })

  test.each([
    ['menos de 20 puntos', track(loop(10))],
    ['no es JSON', 'hola'],
    ['null', 'null'],
    ['sin points', '{"x":1}'],
    ['points no es lista', '{"points":"abc"}'],
    ['más de 400 puntos', track(loop(401))],
  ])('rechaza: %s', (_n, content) => {
    expect(() => parseTrack(content)).toThrow(GroqError)
  })

  test('los puntos inválidos se descartan; si quedan pocos, error', () => {
    const mixed = [...loop(30), [91, 0], [0, 181], ['a', 'b'], [1], null, 5]
    expect(parseTrack(track(mixed)).trace.length).toBeGreaterThanOrEqual(30)
    expect(() => parseTrack(track([...loop(10), [91, 0], ['a', 'b']]))).toThrow(GroqError)
  })

  test('puntos repetidos seguidos se quitan', () => {
    const dup = loop(30).flatMap((p) => [p, p])
    expect(parseTrack(track(dup)).trace.length).toBeLessThanOrEqual(31)
  })

  test('con un lugar de referencia, un trazado a más de 25 km se rechaza', () => {
    expect(() => parseTrack(track(loop(40, 10, 10)), { lat: 45.62, lon: 9.28 })).toThrow('lejos')
    expect(parseTrack(track(loop()), { lat: 45.62, lon: 9.28 }).trace.length).toBeGreaterThan(30)
  })

  test('puntos casi iguales (un montón en el mismo sitio) no son un trazado', () => {
    const blob = Array.from({ length: 40 }, (_, i) => [45 + i * 1e-6, 9])
    expect(() => parseTrack(track(blob))).toThrow(GroqError)
  })

  test('más de 300 puntos se simplifican a 300', () => {
    expect(parseTrack(track(loop(380))).trace.length).toBeLessThanOrEqual(300)
  })
})

describe('generateTrack', () => {
  test('envía nombre, simulador, tipo y la referencia, y devuelve el trazado', async () => {
    let body = ''
    const { deps } = harness((_u, init) => {
      body = String(init?.body)
      return chat(track(loop()))
    })
    const r = await generateTrack({ name: 'Monza GP', sim: 'Assetto Corsa', kind: 'circuit', anchor: { lat: 45.62, lon: 9.28 } }, KEY, 'm1', deps)
    expect(r.trace.length).toBeGreaterThan(30)
    expect(body).toContain('Monza GP')
    expect(body).toContain('45.62')
    expect(body).not.toContain(KEY)
    expect(JSON.parse(body).temperature).toBe(0)
  })

  test('los errores de Groq salen en español', async () => {
    const { deps } = harness(() => json({}, 429))
    await expect(generateTrack({ name: 'x', kind: 'circuit' }, KEY, 'm', deps)).rejects.toThrow('límite de uso')
  })
})

describe('parseVehicleInfo', () => {
  test('lee la consulta y el pais', () => {
    expect(parseVehicleInfo('{"query":"Toyota AE86","country":"jp"}')).toEqual({ query: 'Toyota AE86', country: 'JP' })
  })

  test('el pais es opcional y se descarta si no es un codigo de 2 letras', () => {
    expect(parseVehicleInfo('{"query":"Seat Ibiza"}')).toEqual({ query: 'Seat Ibiza' })
    expect(parseVehicleInfo('{"query":"Seat Ibiza","country":"España"}')).toEqual({ query: 'Seat Ibiza' })
  })

  test('extrae el JSON de entre texto', () => {
    const wrapped = ['Claro:', '```json', '{"query":"Ferrari 296 GT3"}', '```'].join(String.fromCharCode(10))
    expect(parseVehicleInfo(wrapped)).toEqual({ query: 'Ferrari 296 GT3' })
  })

  test.each([['no es JSON', 'hola'], ['sin consulta', '{"country":"IT"}'], ['consulta vacia', '{"query":"  "}'], ['consulta enorme', JSON.stringify({ query: 'x'.repeat(200) })], ['consulta no es texto', '{"query":5}']])(
    'rechaza: %s',
    (_n, content) => {
      expect(() => parseVehicleInfo(content)).toThrow(GroqError)
    },
  )
})

describe('describeVehicle', () => {
  test('envia solo marca, modelo, anio y version, y devuelve la consulta', async () => {
    let body = ''
    const { deps } = harness((_u, init) => {
      body = String(init?.body)
      return chat('{"query":"Toyota Corolla AE86","country":"JP"}')
    })
    const r = await describeVehicle({ make: 'Toyota', model: 'AE86', year: 1985 }, KEY, 'm1', deps)
    expect(r).toEqual({ query: 'Toyota Corolla AE86', country: 'JP' })
    expect(body).toContain('Toyota')
    expect(body).toContain('1985')
    expect(body).not.toContain(KEY)
  })

  test('los errores de Groq salen en espanol', async () => {
    const { deps } = harness(() => json({}, 401))
    await expect(describeVehicle({ make: 'a', model: 'b' }, KEY, 'm', deps)).rejects.toThrow('La clave de Groq no es válida.')
  })
})
