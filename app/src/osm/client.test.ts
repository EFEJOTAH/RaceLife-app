import { beforeEach, describe, expect, test, vi } from 'vitest'
import { buildTrackQuery, fetchRoute, fetchTrack, OsmError,resetOsmClient, searchPlaces, type OsmDeps } from './client'
import nominatimRaw from './fixtures/nominatim-monza.json?raw'
import overpassRaw from './fixtures/overpass-monza.json?raw'
import type { Place } from './types'

const MSG = {
  noPlace: 'No se encontró ningún lugar con ese nombre.',
  noTrace: 'No hay un trazado con ese nombre en OpenStreetMap. Puedes dejar el circuito sin mapa.',
  offline: 'Sin conexión. Vuelve a intentarlo cuando tengas internet.',
  tooMany: 'Demasiadas peticiones. Espera un minuto antes de volver a buscar.',
  busy: 'El servicio de mapas no responde ahora. Inténtalo más tarde.',
  timeout: 'La búsqueda tardó demasiado. Inténtalo más tarde.',
  garbled: 'El servicio de mapas devolvió una respuesta que no se entiende.',
}

type Call = { url: string; init?: RequestInit; at: number }
function harness(respond: (url: string, n: number) => Response | Promise<Response>) {
  let clock = 1_000_000
  const calls: Call[] = []
  const deps: OsmDeps = {
    now: () => clock,
    sleep: async (ms) => {
      clock += ms // el reloj falso avanza al «dormir»: no se espera de verdad
    },
    fetch: (async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init, at: clock })
      return respond(String(url), calls.length)
    }) as typeof fetch,
  }
  return { deps, calls }
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const text = (body: string, status = 200) => new Response(body, { status })

const monza: Place = {
  id: 'node2396618135', name: 'Autodromo Nazionale di Monza', lat: 45.6191059, lon: 9.282641,
  bbox: [45.6190559, 9.282591, 45.6191559, 9.282691], kind: 'leisure/sports_centre',
}

beforeEach(() => resetOsmClient())

describe('searchPlaces', () => {
  test('pide a Nominatim con la URL exacta y codifica nombres con tildes, espacios y &', async () => {
    const { deps, calls } = harness(() => text(nominatimRaw))
    await searchPlaces('Nürburgring Nordschleife', deps)
    await searchPlaces('Fafe & Cabeceiras', deps)
    expect(calls[0].url).toBe(
      'https://nominatim.openstreetmap.org/search?q=N%C3%BCrburgring%20Nordschleife&format=jsonv2&limit=5',
    )
    expect(calls[1].url).toBe(
      'https://nominatim.openstreetmap.org/search?q=Fafe%20%26%20Cabeceiras&format=jsonv2&limit=5',
    )
  })

  test('devuelve los lugares leídos de la respuesta real', async () => {
    const { deps } = harness(() => text(nominatimRaw))
    const places = await searchPlaces('Autodromo Nazionale Monza', deps)
    expect(places).toHaveLength(1)
    expect(places[0].id).toBe('node2396618135')
  })

  test('una lista vacía es un error claro', async () => {
    const { deps } = harness(() => json([]))
    await expect(searchPlaces('Zxqv', deps)).rejects.toThrow(MSG.noPlace)
  })

  test('si el texto completo no encuentra nada, se prueba quitando palabras del final', async () => {
    const { deps, calls } = harness((url) =>
      new URL(url).searchParams.get('q') === 'Monza' ? text(nominatimRaw) : json([]),
    )
    const places = await searchPlaces('Monza GP Italia', deps)
    expect(places).toHaveLength(1)
    expect(calls.map((c) => new URL(c.url).searchParams.get('q'))).toEqual(['Monza GP Italia', 'Monza GP', 'Monza'])
  })

  test('si el texto completo no da nada, se juntan los resultados de las versiones más cortas y las calles van detrás', async () => {
    const street = [{ place_id: 9, osm_type: 'way', osm_id: 9, lat: '-26', lon: '28', display_name: 'Monza Close, Johannesburgo', category: 'highway', type: 'service', boundingbox: ['-26.1', '-26.0', '28.0', '28.1'] }]
    const { deps } = harness((url) => {
      const q = new URL(url).searchParams.get('q')
      return q === 'Monza GP' ? json(street) : q === 'Monza' ? text(nominatimRaw) : json([])
    })
    const places = await searchPlaces('Monza GP Italia', deps)
    expect(places.map((p) => p.id)).toEqual(['node2396618135', 'way9'])
  })

  test('si el texto completo ya encuentra algo, no se hacen más peticiones', async () => {
    const { deps, calls } = harness(() => text(nominatimRaw))
    await searchPlaces('Autodromo Nazionale Monza', deps)
    expect(calls).toHaveLength(1)
  })

  test('sin resultados con ninguna versión del texto, error de «no se encontró» y sin pasar de 3 peticiones', async () => {
    const { deps, calls } = harness(() => json([]))
    await expect(searchPlaces('uno dos tres cuatro cinco', deps)).rejects.toThrow(MSG.noPlace)
    expect(calls).toHaveLength(3)
  })

  test('con loose=false solo se prueba el texto exacto', async () => {
    const { deps, calls } = harness(() => json([]))
    await expect(searchPlaces('Monza GP Italia', deps, false)).rejects.toThrow(MSG.noPlace)
    expect(calls).toHaveLength(1)
  })

  test('un texto vacío no hace ninguna petición', async () => {
    const { deps, calls } = harness(() => json([]))
    await expect(searchPlaces('   ', deps)).rejects.toThrow('Escribe un nombre para buscar.')
    expect(calls).toHaveLength(0)
  })

  test('la misma búsqueda (sin importar mayúsculas ni espacios de más) usa la caché', async () => {
    const { deps, calls } = harness(() => text(nominatimRaw))
    await searchPlaces('Monza', deps)
    await searchPlaces('  monza ', deps)
    await searchPlaces('MONZA', deps)
    expect(calls).toHaveLength(1)
  })

  test('un error no se guarda en la caché: al buscar otra vez se vuelve a preguntar', async () => {
    const { deps, calls } = harness((_u, n) => (n === 1 ? text('x', 503) : text(nominatimRaw)))
    await expect(searchPlaces('Monza', deps)).rejects.toThrow(MSG.busy)
    await expect(searchPlaces('Monza', deps)).resolves.toHaveLength(1)
    expect(calls).toHaveLength(2)
  })
})

describe('fetchRoute (reserva cuando Overpass no contesta)', () => {
  const ends: [number, number][] = [[42.541, -6.536], [42.533, -6.515]]

  test('pide longitud,latitud a OSRM y devuelve latitud,longitud', async () => {
    const { deps, calls } = harness(() => text(JSON.stringify({ code: 'Ok', routes: [{ geometry: { coordinates: [[-6.536, 42.541], [-6.515, 42.533]] } }] })))
    expect(await fetchRoute(ends, deps)).toEqual(ends)
    expect(calls[0].url).toBe('https://router.project-osrm.org/route/v1/driving/-6.536,42.541;-6.515,42.533?overview=full&geometries=geojson')
  })

  test('sin línea que valga, error en español', async () => {
    const { deps } = harness(() => text('{"code":"Ok","routes":[]}'))
    await expect(fetchRoute(ends, deps)).rejects.toThrow(MSG.garbled)
  })
})

describe('buildTrackQuery', () => {
  test('circuito: tramos raceway alrededor del lugar', () => {
    expect(buildTrackQuery(monza, 'circuit', 'Monza')).toBe(
      '[out:json][timeout:25];way["highway"="raceway"](around:2500,45.6191059,9.282641);out geom;',
    )
  })

  test('circuito con un lugar grande (ciudad): usa su rectángulo, no un radio desde el centro', () => {
    const city: Place = { ...monza, id: 'relation45319', lat: 45.5844865, lon: 9.2749057, bbox: [45.5532615, 9.2270251, 45.6322239, 9.3243874], kind: 'boundary/administrative' }
    expect(buildTrackQuery(city, 'circuit', 'Monza')).toBe(
      '[out:json][timeout:25];way["highway"="raceway"](45.553261,9.227025,45.632224,9.324387);out geom;',
    )
  })

  test('circuito con un lugar enorme (país o región): vuelve al radio para no pedir miles de tramos', () => {
    const country: Place = { ...monza, bbox: [36, -9.3, 43.8, 3.3] }
    expect(buildTrackQuery(country, 'circuit', 'Monza')).toContain('around:2500')
  })

  test('tramo: busca por nombre de vía en el rectángulo del lugar ampliado 0,05°', () => {
    expect(buildTrackQuery(monza, 'stage', 'Fafe')).toBe(
      '[out:json][timeout:25];way["highway"]["name"~"^Fafe$",i](45.569056,9.232591,45.669156,9.332691);out geom;',
    )
  })

  test('sin bbox se usa lat/lon ± 0,1°', () => {
    const { bbox: _bbox, ...noBox } = monza
    expect(buildTrackQuery(noBox, 'road', 'N-222')).toBe(
      '[out:json][timeout:25];way["highway"]["name"~"^N-222$",i](45.519106,9.182641,45.719106,9.382641);out geom;',
    )
  })

  test('el nombre se escapa para la expresión regular y para las comillas de Overpass', () => {
    const q = buildTrackQuery(monza, 'stage', 'Tramo "A" (1.5)')
    expect(q).toContain('["name"~"^Tramo \\"A\\" \\\\(1\\\\.5\\\\)$",i]')
  })
})

describe('fetchTrack', () => {
  test('con la respuesta real de Monza devuelve un trazado cerrado', async () => {
    const { deps, calls } = harness(() => text(overpassRaw))
    const r = await fetchTrack(monza, 'circuit', 'Monza', deps)
    expect(r.closed).toBe(true)
    expect(r.trace.length).toBeLessThanOrEqual(500)
    expect(calls[0].url).toBe(
      'https://overpass-api.de/api/interpreter?data=' +
        encodeURIComponent(buildTrackQuery(monza, 'circuit', 'Monza')),
    )
  })

  test('Overpass tarda a veces 26–38 s: una respuesta a los 30 s todavía se acepta', async () => {
    vi.useFakeTimers()
    try {
      const { deps } = harness(() => text(''))
      deps.fetch = ((_u: string, init?: RequestInit) =>
        new Promise<Response>((res, rej) => {
          init?.signal?.addEventListener('abort', () => rej(Object.assign(new Error('abort'), { name: 'AbortError' })))
          setTimeout(() => res(text(overpassRaw)), 30_000)
        })) as typeof fetch
      const p = fetchTrack(monza, 'circuit', 'Monza', deps)
      await vi.advanceTimersByTimeAsync(31_000)
      await expect(p).resolves.toMatchObject({ closed: true })
    } finally {
      vi.useRealTimers()
    }
  })

  test('una respuesta sin tramos es «no hay trazado», no un fallo', async () => {
    const { deps } = harness(() => json({ elements: [] }))
    await expect(fetchTrack(monza, 'circuit', 'Monza', deps)).rejects.toThrow(MSG.noTrace)
  })

  test('una respuesta con demasiados tramos se rechaza sin intentar unirlos', async () => {
    const elements = Array.from({ length: 1501 }, (_, i) => ({
      type: 'way', id: i + 1, tags: {}, geometry: [{ lat: 1, lon: i * 0.001 }, { lat: 1, lon: i * 0.001 + 0.0005 }],
    }))
    const { deps } = harness(() => json({ elements }))
    await expect(fetchTrack(monza, 'circuit', 'Monza', deps)).rejects.toThrow(
      'La respuesta del servicio de mapas es demasiado grande.',
    )
  })

  test('tramos que solo son pista de boxes tampoco dan trazado', async () => {
    const body = {
      elements: [{ type: 'way', id: 1, tags: { name: 'Pit Lane' }, geometry: [{ lat: 1, lon: 1 }, { lat: 2, lon: 2 }] }],
    }
    const { deps } = harness(() => json(body))
    await expect(fetchTrack(monza, 'circuit', 'Monza', deps)).rejects.toThrow(MSG.noTrace)
  })
})

describe('ritmo y repetición', () => {
  test('dos peticiones seguidas empiezan con al menos 1 100 ms de separación', async () => {
    const { deps, calls } = harness((url) => (url.includes('nominatim') ? text(nominatimRaw) : text(overpassRaw)))
    await searchPlaces('Monza', deps)
    await fetchTrack(monza, 'circuit', 'Monza', deps)
    expect(calls).toHaveLength(2)
    expect(calls[1].at - calls[0].at).toBeGreaterThanOrEqual(1100)
  })

  test('dos búsquedas lanzadas a la vez también se separan', async () => {
    const { deps, calls } = harness(() => text(nominatimRaw))
    await Promise.all([searchPlaces('Monza', deps), searchPlaces('Spa', deps), searchPlaces('Imola', deps)])
    expect(calls).toHaveLength(3)
    expect(calls[1].at - calls[0].at).toBeGreaterThanOrEqual(1100)
    expect(calls[2].at - calls[1].at).toBeGreaterThanOrEqual(1100)
  })

  test('un error no rompe la cola: la petición siguiente sigue respetando el ritmo', async () => {
    const { deps, calls } = harness((_u, n) => (n === 1 ? text('x', 429) : text(nominatimRaw)))
    await expect(searchPlaces('Monza', deps)).rejects.toThrow(MSG.tooMany)
    await searchPlaces('Spa', deps)
    expect(calls[1].at - calls[0].at).toBeGreaterThanOrEqual(1100)
  })
})

describe('errores', () => {
  test.each([
    [429, MSG.tooMany],
    [500, MSG.busy],
    [502, MSG.busy],
    [504, MSG.busy],
    [403, MSG.busy],
  ])('HTTP %i da su mensaje y NO reintenta (una sola llamada)', async (status, message) => {
    const { deps, calls } = harness(() => text('# error', status))
    await expect(searchPlaces('Monza', deps)).rejects.toThrow(message)
    await expect(fetchTrack(monza, 'circuit', 'Monza', deps)).rejects.toThrow(message)
    expect(calls).toHaveLength(2) // una por llamada del usuario, ninguna de reintento
  })

  test('los errores son OsmError con mensaje listo para mostrar', async () => {
    const { deps } = harness(() => text('x', 500))
    await expect(searchPlaces('Monza', deps)).rejects.toBeInstanceOf(OsmError)
  })

  test('un fetch que rechaza (sin red) da el mensaje de sin conexión', async () => {
    const deps: OsmDeps = {
      now: () => 0,
      sleep: async () => {},
      fetch: (async () => {
        throw new TypeError('Failed to fetch')
      }) as typeof fetch,
    }
    await expect(searchPlaces('Monza', deps)).rejects.toThrow(MSG.offline)
    await expect(fetchTrack(monza, 'circuit', 'Monza', deps)).rejects.toThrow(MSG.offline)
  })

  test('el tiempo agotado se corta con AbortController y da su mensaje, sin reintentar', async () => {
    let calls = 0
    const deps: OsmDeps = {
      now: () => Date.now(),
      sleep: async () => {},
      timeoutMs: 20,
      fetch: ((_url: string, init?: RequestInit) => {
        calls++
        return new Promise((_ok, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
        })
      }) as typeof fetch,
    }
    await expect(searchPlaces('Monza', deps)).rejects.toThrow(MSG.timeout)
    expect(calls).toBe(1)
  })

  test('un cuerpo que no es JSON da el mensaje de respuesta que no se entiende', async () => {
    const { deps } = harness(() => text('<html>no soy json</html>'))
    await expect(searchPlaces('Monza', deps)).rejects.toThrow(MSG.garbled)
    await expect(fetchTrack(monza, 'circuit', 'Monza', deps)).rejects.toThrow(MSG.garbled)
  })

  test('una respuesta enorme se rechaza sin intentar leerla entera como datos', async () => {
    const { deps } = harness(() => text('x'.repeat(5_000_001)))
    await expect(fetchTrack(monza, 'circuit', 'Monza', deps)).rejects.toThrow(
      'La respuesta del servicio de mapas es demasiado grande.',
    )
  })

  test('sin conexión según el navegador no se hace ninguna petición', async () => {
    const { deps, calls } = harness(() => text(nominatimRaw))
    const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
    Object.defineProperty(globalThis, 'navigator', { value: { onLine: false }, configurable: true })
    try {
      await expect(searchPlaces('Monza', deps)).rejects.toThrow(MSG.offline)
      expect(calls).toHaveLength(0)
    } finally {
      if (original) Object.defineProperty(globalThis, 'navigator', original)
      else delete (globalThis as { navigator?: unknown }).navigator
    }
  })
})

describe('privacidad', () => {
  test('las peticiones no llevan cabeceras propias y solo envían el texto buscado', async () => {
    const { deps, calls } = harness((url) => (url.includes('nominatim') ? text(nominatimRaw) : text(overpassRaw)))
    await searchPlaces('Monza Italia', deps)
    await fetchTrack(monza, 'circuit', 'Monza', deps)
    for (const c of calls) {
      expect(c.init).not.toHaveProperty('headers')
      expect(c.init).not.toHaveProperty('body')
      expect(c.init).not.toHaveProperty('credentials')
      expect(c.init?.signal).toBeDefined()
    }
    expect(decodeURIComponent(calls[0].url)).toContain('q=Monza Italia')
  })
})
