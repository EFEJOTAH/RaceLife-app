import { describe, expect, test } from 'vitest'
import { traceLengthKm, type LatLon } from '../lib/geo'
import nominatimRaw from './fixtures/nominatim-monza.json?raw'
import overpassRaw from './fixtures/overpass-monza.json?raw'
import { parseNominatim, parseOverpassWays, pickTrace } from './parse'
import type { Way } from './types'

// Respuestas REALES de Nominatim y Overpass para Monza (ver el registro de la ejecución).
const nominatim: unknown = JSON.parse(nominatimRaw)
const overpass: unknown = JSON.parse(overpassRaw)
const key = (p: LatLon) => `${p[0]},${p[1]}`
const way = (id: number, points: LatLon[], tags: Record<string, string> = {}): Way => ({ id, tags, points })

describe('parseNominatim', () => {
  test('lee el lugar de Monza de la respuesta real', () => {
    const places = parseNominatim(nominatim)
    expect(places).toHaveLength(1)
    expect(places[0]).toMatchObject({
      id: 'node2396618135',
      lat: 45.6191059,
      lon: 9.282641,
      kind: 'leisure/sports_centre',
    })
    expect(places[0].name).toContain('Autodromo Nazionale di Monza')
  })

  test('reordena el boundingbox de Nominatim [sur, norte, oeste, este] a [sur, oeste, norte, este]', () => {
    expect(parseNominatim(nominatim)[0].bbox).toEqual([45.6190559, 9.282591, 45.6191559, 9.282691])
  })

  test('acepta class en lugar de category y números en lugar de texto', () => {
    const [p] = parseNominatim([
      { osm_type: 'way', osm_id: 7, lat: 1.5, lon: 2.5, class: 'highway', type: 'raceway', display_name: 'X, Y' },
    ])
    expect(p).toMatchObject({ id: 'way7', lat: 1.5, lon: 2.5, kind: 'highway/raceway', name: 'X, Y' })
    expect(p.bbox).toBeUndefined()
  })

  test('entradas malformadas dan lista vacía sin lanzar', () => {
    for (const bad of [null, undefined, {}, 'x', 5, [], [null], [5], [{}], [{ lat: 'a', lon: 'b' }], [{ lat: '1' }]]) {
      expect(() => parseNominatim(bad)).not.toThrow()
      expect(parseNominatim(bad)).toEqual([])
    }
  })

  test('descarta lugares con coordenadas imposibles o sin nombre', () => {
    const r = parseNominatim([
      { osm_type: 'node', osm_id: 1, lat: '95', lon: '0', display_name: 'Polo raro' },
      { osm_type: 'node', osm_id: 2, lat: '10', lon: '10' },
      { osm_type: 'node', osm_id: 3, lat: '10', lon: '10', display_name: 'Bien' },
    ])
    expect(r.map((p) => p.id)).toEqual(['node3'])
  })
})

describe('parseOverpassWays', () => {
  test('lee los 50 tramos de la respuesta real de Monza', () => {
    const ways = parseOverpassWays(overpass)
    expect(ways).toHaveLength(50)
    const first = ways.find((w) => w.id === 19842206)!
    expect(first.tags.name).toBe('Rettifilo di partenza')
    expect(first.points).toHaveLength(7)
    expect(first.points[0]).toEqual([expect.any(Number), expect.any(Number)])
    expect(first.points[0][0]).toBeGreaterThan(45)
    expect(first.points[0][1]).toBeGreaterThan(9)
  })

  test('entradas malformadas dan lista vacía sin lanzar', () => {
    const bad: unknown[] = [
      null, undefined, {}, 'x', 5, { elements: 'x' }, { elements: null },
      { elements: [null, 5, 'x'] },
      { elements: [{ type: 'node', id: 1, lat: 1, lon: 1 }] },
      { elements: [{ type: 'way', id: 1 }] },
      { elements: [{ type: 'way', id: 1, geometry: [{ lat: 1, lon: 1 }] }] },
      { elements: [{ type: 'way', id: 1, geometry: [{ lat: 1, lon: 1 }, { lat: 95, lon: 1 }] }] },
      { elements: [{ type: 'way', id: 1, geometry: [{ lat: 1, lon: 1 }, { lat: 1, lon: 181 }] }] },
      { elements: [{ type: 'way', id: 1, geometry: [{ lat: 1, lon: 1 }, { lat: 'a', lon: 1 }] }] },
      { elements: [{ type: 'way', geometry: [{ lat: 1, lon: 1 }, { lat: 2, lon: 2 }] }] },
    ]
    for (const b of bad) {
      expect(() => parseOverpassWays(b)).not.toThrow()
      expect(parseOverpassWays(b)).toEqual([])
    }
  })

  test('un tramo válido junto a uno roto: solo queda el válido, con sus etiquetas de texto', () => {
    const ways = parseOverpassWays({
      elements: [
        { type: 'way', id: 1, tags: { name: 'A', lanes: 2 }, geometry: [{ lat: 1, lon: 1 }, { lat: 2, lon: 2 }] },
        { type: 'way', id: 2, geometry: [{ lat: 1, lon: 1 }] },
      ],
    })
    expect(ways).toHaveLength(1)
    expect(ways[0]).toEqual({ id: 1, tags: { name: 'A' }, points: [[1, 1], [2, 2]] })
  })
})

describe('pickTrace', () => {
  test('con la respuesta real de Monza da un circuito completo y razonable', () => {
    const r = pickTrace(parseOverpassWays(overpass))!
    expect(r).toBeDefined()
    expect(r.trace.length).toBeGreaterThanOrEqual(2)
    expect(r.trace.length).toBeLessThanOrEqual(500)
    expect(r.lengthKm).toBeGreaterThan(4)
    expect(r.lengthKm).toBeLessThan(8) // el circuito mide ≈ 5,8 km
    for (const [lat, lon] of r.trace) {
      expect(lat).toBeGreaterThan(45.5)
      expect(lat).toBeLessThan(45.7)
      expect(lon).toBeGreaterThan(9.2)
      expect(lon).toBeLessThan(9.4)
    }
    expect(r.closed).toBe(true)
  })

  test('la pista de boxes y las ruinas del óvalo no entran en el trazado de Monza', () => {
    const ways = parseOverpassWays(overpass)
    const r = pickTrace(ways)!
    const isOutsider = (w: Way) => w.tags.name === 'Pit Lane' || w.tags.historic === 'ruins'
    const outsiders = ways.filter(isOutsider)
    expect(outsiders.length).toBeGreaterThan(5)
    // puntos que SOLO pertenecen a tramos excluidos (no los comparte ningún tramo bueno)
    const good = new Set(ways.filter((w) => !isOutsider(w)).flatMap((w) => w.points.map(key)))
    const onlyOutsiders = outsiders.flatMap((w) => w.points).filter((p) => !good.has(key(p)))
    expect(onlyOutsiders.length).toBeGreaterThan(20)
    const trace = new Set(r.trace.map(key))
    for (const p of onlyOutsiders) expect(trace.has(key(p))).toBe(false)
  })

  test('sin tramos o solo con tramos auxiliares no hay trazado', () => {
    expect(pickTrace([])).toBeUndefined()
    expect(pickTrace([way(1, [[0, 0], [0, 1]], { name: 'Pit Lane' })])).toBeUndefined()
    expect(pickTrace([way(1, [[0, 0], [0, 1]], { historic: 'ruins' })])).toBeUndefined()
  })

  test.each([
    ['name: Pit Lane', { name: 'Pit Lane' }],
    ['name: Pit lane Sur (sin mayúsculas exactas)', { name: 'pit lane sur' }],
    ['name: Paddock', { name: 'Paddock acceso' }],
    ['raceway=pit_lane', { raceway: 'pit_lane' }],
    ['service', { service: 'pit_lane' }],
    ['historic=ruins', { historic: 'ruins' }],
    ['area=yes', { area: 'yes' }],
    // access=private es «blando»: si sin ese tramo el bucle queda abierto y con él cierra, se usa (ver más abajo)
  ])('un tramo auxiliar (%s) junto al circuito no altera el resultado', (_name, tags) => {
    const main = [way(1, [[0, 0], [0, 1]]), way(2, [[0, 1], [0, 2]])]
    const alone = pickTrace(main)!
    const withAux = pickTrace([...main, way(3, [[0, 0], [0.3, 0.5], [0, 1]], tags)])!
    expect(withAux.trace).toEqual(alone.trace)
  })

  test('access=no NO excluye: es la etiqueta del circuito principal de Monza', () => {
    const r = pickTrace([way(1, [[0, 0], [0, 1]], { access: 'no' }), way(2, [[0, 1], [0, 2]], { access: 'no' })])!
    expect(r.trace).toEqual([[0, 0], [0, 1], [0, 2]])
  })

  test('un circuito con TODOS sus tramos access=private (pista privada o de club) sí da trazado', () => {
    const r = pickTrace([
      way(1, [[0, 0], [0, 2], [2, 2]], { access: 'private' }),
      way(2, [[2, 2], [2, 0], [0, 0]], { access: 'private' }),
    ])!
    expect(r.closed).toBe(true)
  })

  test('si un solo tramo del bucle es access=private, el bucle no queda cortado', () => {
    const r = pickTrace([
      way(1, [[0, 0], [0, 2], [2, 2]]),
      way(2, [[2, 2], [2, 0], [0, 0]], { access: 'private' }),
    ])!
    expect(r.closed).toBe(true)
    expect(r.trace.some(([lat, lon]) => lat === 2 && lon === 0)).toBe(true)
  })

  test('la pista de boxes sigue fuera aunque todo lo demás sea access=private', () => {
    const r = pickTrace([
      way(1, [[0, 0], [0, 2], [2, 2]], { access: 'private' }),
      way(2, [[2, 2], [2, 0], [0, 0]], { access: 'private' }),
      way(3, [[0, 0], [0.3, 0.5], [0, 1]], { name: 'Pit Lane' }),
    ])!
    expect(r.trace.some(([lat]) => lat === 0.3)).toBe(false)
  })

  test.each(['stage', 'road'] as const)(
    '%s: el nombre ya se filtró en la consulta, así que no se descarta nada por parecerse a «box» o «paddock»',
    (kind) => {
      const r = pickTrace([way(1, [[0, 0], [0, 1]], { name: 'Box Hill Road' }), way(2, [[0, 1], [0, 2]], { name: 'Box Hill Road' })], kind)!
      expect(r.trace).toEqual([[0, 0], [0, 1], [0, 2]])
      expect(pickTrace([way(1, [[0, 0], [0, 1]], { name: 'Calle del Paddock' })], kind)).toBeDefined()
    },
  )

  test('un circuito cuyo nombre contiene «box» (Boxberg Ring) no se descarta', () => {
    expect(pickTrace([way(1, [[0, 0], [0, 1]], { name: 'Boxberg Ring' })])).toBeDefined()
    expect(pickTrace([way(1, [[0, 0], [0, 1]], { name: 'Boxes norte' })])).toBeUndefined()
  })

  test('dos circuitos separados: se devuelve el más largo', () => {
    const small = way(1, [[10, 10], [10, 10.1], [10.1, 10.1], [10, 10]])
    const big = [way(2, [[0, 0], [0, 2], [2, 2]]), way(3, [[2, 2], [2, 0], [0, 0]])]
    const r = pickTrace([small, ...big])!
    expect(r.closed).toBe(true)
    expect(r.trace.every(([lat]) => lat < 5)).toBe(true)
  })

  test('lengthKm es el del trazado completo y no el del simplificado', () => {
    const circle: LatLon[] = Array.from({ length: 1200 }, (_, i) => {
      const a = (i / 1199) * 2 * Math.PI
      return [45 + 0.01 * Math.sin(a), 9 + 0.014 * Math.cos(a)]
    })
    const r = pickTrace([way(1, circle)])!
    expect(r.trace.length).toBeLessThanOrEqual(500)
    expect(Math.abs(r.lengthKm - traceLengthKm(circle))).toBeLessThan(1e-9)
    expect(r.lengthKm).toBeGreaterThan(traceLengthKm(r.trace))
  })

  test('un solo tramo con dos puntos iguales no es un trazado', () => {
    expect(pickTrace([way(1, [[1, 1], [1, 1]])])).toBeUndefined()
  })
})
