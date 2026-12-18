import { describe, expect, it } from 'vitest'
import type { Way } from '../osm/types'
import { buildStage } from './build'
import { paceNotes, parseGpx, projector, resample, routeThrough } from './geo'

const way = (id: number, points: [number, number][], tags: Record<string, string> = { highway: 'tertiary' }): Way => ({ id, tags, points })

describe('recorrido', () => {
  const ways = [
    way(1, [[42, -6], [42, -5.999], [42, -5.998]]),
    way(2, [[42, -5.999], [42.001, -5.999]], { highway: 'track' }),
    way(3, [[43, -5], [43, -4.999]]), // carretera suelta, sin unión
  ]
  it('sigue las carreteras entre los puntos marcados y sabe si es tierra', () => {
    const r = routeThrough(ways, [[42, -6], [42.00101, -5.99901]])!
    expect(r.points).toEqual([[42, -6], [42, -5.999], [42.001, -5.999]])
    expect(r.unpaved).toBe(true)
  })
  it('sin unión no inventa nada', () => {
    expect(routeThrough(ways, [[42, -6], [43, -5]])).toBeUndefined()
  })
  it('lee un GPX', () => {
    expect(parseGpx('<gpx><trk><trkseg><trkpt lat="42.1" lon="-6.2"/><trkpt lon="-6.3" lat="42.2"><ele>1</ele></trkpt></trkseg></trk></gpx>')).toEqual([[42.1, -6.2], [42.2, -6.3]])
  })
  it('las notas dicen el lado correcto: rumbo norte y giro a la izquierda (oeste)', () => {
    // x = este, z = sur: el norte es z negativa
    const arc = Array.from({ length: 16 }, (_, i): [number, number] => {
      const a = (i / 15) * (Math.PI / 2)
      return [-(30 - 30 * Math.cos(a)), -100 - 30 * Math.sin(a)]
    })
    const notes = paceNotes(resample([[0, 0], [0, -100], ...arc, [-130, -130]], 3), 3)
    expect(notes).toHaveLength(1)
    expect(notes[0].text).toMatch(/izquierda 2/)
  })
})

/** Lee lo justo de un kn5 para comprobarlo. */
function readKn5(b: Uint8Array) {
  const v = new DataView(b.buffer, b.byteOffset)
  let at = 6
  const i32 = () => v.getInt32((at += 4) - 4, true)
  const str = () => {
    const n = i32()
    return new TextDecoder().decode(b.subarray(at, (at += n)))
  }
  expect(new TextDecoder().decode(b.subarray(0, 6))).toBe('sc6969')
  expect(i32()).toBe(5)
  for (let n = i32(); n > 0; n--) {
    i32()
    str()
    const size = i32()
    at += size
  }
  for (let n = i32(); n > 0; n--) {
    str()
    str()
    at += 6
    for (let p = i32(); p > 0; p--) {
      str()
      at += 40
    }
    for (let s = i32(); s > 0; s--) {
      str()
      i32()
      str()
    }
  }
  const meshes: { name: string; verts: number[][]; idx: number[] }[] = []
  const dummies = new Map<string, number[]>()
  const node = () => {
    const cls = i32()
    const name = str()
    const kids = i32()
    at += 1
    if (cls === 1) {
      dummies.set(name, Array.from({ length: 16 }, (_, k) => v.getFloat32(at + k * 4, true)))
      at += 64
    } else {
      at += 3
      const n = i32()
      const verts = Array.from({ length: n }, (_, i) => [0, 1, 2].map((k) => v.getFloat32(at + i * 44 + k * 4, true)))
      at += n * 44
      const ic = i32()
      const idx = Array.from({ length: ic }, (_, i) => v.getUint16(at + i * 2, true))
      at += ic * 2 + 33
      meshes.push({ name, verts, idx })
    }
    for (let k = 0; k < kids; k++) node()
  }
  node()
  expect(at).toBe(b.length)
  return { meshes, dummies }
}

describe('generador', () => {
  it('escribe una pista válida: carretera hacia arriba, terreno por debajo, salida y meta', async () => {
    const origin: [number, number] = [42.5, -6.5]
    const proj = projector(origin)
    const points = [[0, 0], [0, -300], [200, -500]].map((p) => proj.from(p as [number, number]))
    const png = new Uint8Array([1, 2, 3])
    const stage = await buildStage({
      id: 'rl_prueba',
      name: 'Prueba',
      points,
      width: 6,
      unpaved: false,
      heightAt: (p) => 500 + (p[1] - origin[1]) * 20000, // ladera que sube hacia el este
      photo: async () => png,
      textures: { road: png, verge: png, ground: png, gate: png },
    })
    const { meshes, dummies } = readKn5(stage.files[0].data)

    const up = (m: (typeof meshes)[number]) => {
      for (let t = 0; t < m.idx.length; t += 3) {
        const [a, b, c] = [m.verts[m.idx[t]], m.verts[m.idx[t + 1]], m.verts[m.idx[t + 2]]]
        if ((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) < 0) return false
      }
      return true
    }
    const road = meshes.filter((m) => m.name.startsWith('1ROAD'))
    const terrain = meshes.filter((m) => m.name.startsWith('1GRASS_terrain'))
    expect(road.length).toBeGreaterThan(0)
    expect(terrain.length).toBeGreaterThan(0)
    for (const m of [...road, ...terrain]) expect(up(m)).toBe(true)

    // el suelo nunca asoma por encima de la carretera
    const roadVerts = road.flatMap((m) => m.verts)
    let above = 0
    for (const g of terrain.flatMap((m) => m.verts)) {
      for (const r of roadVerts) if (Math.hypot(g[0] - r[0], g[2] - r[2]) < 4 && g[1] >= r[1]) above++
    }
    expect(above).toBe(0)

    // el coche sale por detrás de la línea y mirando hacia ella (al norte)
    const car = dummies.get('AC_START_0')!
    const startL = dummies.get('AC_AB_START_L')!
    expect(car[10]).toBeCloseTo(-1, 3)
    expect(startL[14]).toBeLessThan(car[14])
    expect(startL[12]).toBeLessThan(0) // mirando al norte, la izquierda es el oeste
    for (const name of ['AC_AB_FINISH_L', 'AC_AB_FINISH_R', 'AC_PIT_0', 'AC_HOTLAP_START_0', 'AC_TIME_0_L']) expect(dummies.has(name)).toBe(true)

    const ai = stage.files.find((f) => f.path === 'ai/fast_lane.ai')!.data
    const view = new DataView(ai.buffer)
    const n = view.getInt32(4, true)
    expect(view.getInt32(0, true)).toBe(7)
    expect(ai.length).toBe(16 + n * 92 + 8)
    expect(stage.lengthM).toBeGreaterThan(500)
  })

  it('cada malla física lleva un solo firme en el nombre, también en tierra', async () => {
    const proj = projector([42.5, -6.5])
    const png = new Uint8Array([1])
    const stage = await buildStage({
      id: 'rl_tierra', name: 'Tierra', points: [[0, 0], [0, -300]].map((p) => proj.from(p as [number, number])),
      width: 6, unpaved: true, heightAt: () => 500, textures: { road: png, verge: png, ground: png, gate: png },
    })
    const physical = readKn5(stage.files[0].data).meshes.filter((m) => m.name.startsWith('1'))
    expect(physical.some((m) => m.name.startsWith('1DIRT'))).toBe(true)
    for (const m of physical) expect(['ROAD', 'DIRT', 'GRASS', 'WALL'].filter((k) => m.name.toUpperCase().includes(k)), m.name).toHaveLength(1)
  })
})
