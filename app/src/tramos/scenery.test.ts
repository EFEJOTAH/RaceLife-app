import { describe, expect, it } from 'vitest'
import { parseAsc } from './data'
import type { XZ } from './geo'
import { buildProps, cleanRing, triangulate, type Ground } from './props'
import { canopyPoints, parseCatastro, parseScenery, type Scenery } from './scenery'

describe('datos reales', () => {
  it('del Catastro saca la planta y los pisos, y deja lo que no sobresale del suelo', () => {
    const part = (id: string, floors: number) =>
      `<bu-ext2d:BuildingPart gml:id="${id}"><gml:exterior><gml:LinearRing><gml:posList srsDimension="2">42 -6 42 -5.999 42.001 -5.999 42 -6</gml:posList></gml:LinearRing></gml:exterior><bu-ext2d:numberOfFloorsAboveGround>${floors}</bu-ext2d:numberOfFloorsAboveGround></bu-ext2d:BuildingPart>`
    const found = parseCatastro(`<x>${part('a', 2)}${part('b', 0)}</x>`)
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ id: 'a', floors: 2 })
    expect(found[0].ring[1]).toEqual([42, -5.999])
  })

  it('de OpenStreetMap separa casas, vallas, árboles y postes', () => {
    const geometry = [{ lat: 42, lon: -6 }, { lat: 42, lon: -5.999 }]
    const found = parseScenery({
      elements: [
        { type: 'way', tags: { barrier: 'retaining_wall' }, geometry },
        { type: 'way', tags: { building: 'yes', 'building:levels': '3' }, geometry },
        { type: 'way', tags: { natural: 'tree_row' }, geometry },
        { type: 'node', tags: { natural: 'tree' }, lat: 42, lon: -6 },
        { type: 'node', tags: { power: 'pole' }, lat: 42, lon: -6 },
      ],
    })
    expect(found.barriers).toMatchObject([{ kind: 'wall' }])
    expect(found.buildings).toMatchObject([{ floors: 3 }])
    expect(found.trees.length).toBeGreaterThan(5)
    expect(found.poles).toHaveLength(1)
  })

  it('en la foto, copa oscura y con grano es árbol; prado liso no', () => {
    const photo = (pixel: (i: number) => [number, number, number]) => new Uint8ClampedArray(Array.from({ length: 40 * 40 }, (_, i) => [...pixel(i), 255]).flat())
    expect(canopyPoints(photo((i) => (i % 3 ? [40, 80, 30] : [15, 40, 10])), 40, 40, 10).length).toBeGreaterThan(8)
    expect(canopyPoints(photo(() => [110, 160, 80]), 40, 40, 10)).toHaveLength(0)
  })

  it('lee la rejilla de alturas del IGN con las filas de norte a sur', () => {
    const at = parseAsc('ncols 2\nnrows 2\nxllcorner -6\nyllcorner 42\ncellsize 0.001\n10 10\n20 20\n')!
    expect(at([42.0015, -5.999])).toBeCloseTo(10)
    expect(at([42.0005, -5.999])).toBeCloseTo(20)
    expect(parseAsc('<error/>')).toBeUndefined()
  })
})

describe('objetos del borde', () => {
  // carretera a lo largo del eje x, de 6 m
  const ground: Ground = { to: (p) => p as XZ, height: () => 0, road: (_x, z) => ({ dist: Math.abs(z), half: 3 }) }
  const scenery = (rings: XZ[][]): Scenery => ({ buildings: rings.map((ring) => ({ ring, floors: 2 })), barriers: [], trees: [], woods: [], poles: [] })
  const house: XZ[] = [[0, 8], [10, 8], [10, 16], [0, 16]]

  it('una casa da paredes, puerta y tejado; la que pisa la carretera no sale', () => {
    const props = buildProps(scenery([house, [[0, 1], [10, 1], [10, 9], [0, 9]]]), ground)
    expect(props.map((p) => p.kind).slice(1)).toEqual(['door', 'roof'])
    expect(Math.max(...props[2].pos.filter((_, i) => i % 3 === 1))).toBeGreaterThan(6)
    expect(props.every((p) => p.boxes.length > 0 && p.pos.every(Number.isFinite))).toBe(true)
  })

  it('con contraventanas la puerta trae además una por vano y piso', () => {
    const count = (shutters: boolean) => buildProps(scenery([house]), { ...ground, shutters })[1].idx.length / 6
    expect(count(false)).toBe(1)
    expect(count(true)).toBeGreaterThan(8)
  })

  it('triangula un contorno en L sin salirse', () => {
    const ring = cleanRing([[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]])!
    const size = ([a, b, c]: number[]) => Math.abs((ring[b][0] - ring[a][0]) * (ring[c][1] - ring[a][1]) - (ring[b][1] - ring[a][1]) * (ring[c][0] - ring[a][0])) / 2
    expect(triangulate(ring).reduce((s, t) => s + size(t), 0)).toBeCloseTo(64)
    expect(cleanRing([[0, 0], [1, 0], [0, 1]])).toBeUndefined()
  })
})
