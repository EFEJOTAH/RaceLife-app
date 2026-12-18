import { describe, expect, it } from 'vitest'
import { acrId, buildAcrStage } from './acr'
import { projector } from './geo'

const proj = projector([40, -4])
// recta de 600 m al este y una curva hacia el norte (izquierda)
const points = [
  ...Array.from({ length: 61 }, (_, i) => proj.from([i * 10, 0])),
  ...Array.from({ length: 30 }, (_, i) => {
    const a = ((i + 1) / 30) * (Math.PI / 2)
    return proj.from([600 + 60 * Math.sin(a), -60 * (1 - Math.cos(a))])
  }),
  ...Array.from({ length: 40 }, (_, i) => proj.from([660, -60 - (i + 1) * 10])),
]

describe('tramo para AC Rally', () => {
  it('da una puerta por punto, salida y meta, nota de la curva y malla por firme', async () => {
    const stage = await buildAcrStage({ id: 'rl_x', name: 'Cañón Ñu 2', points, width: 6, unpaved: true, heightAt: () => 500 })
    expect(stage.id).toBe('RlCanonNu2')
    const j = JSON.parse(stage.stageJson)
    expect(j.gates).toHaveLength(j.centreline.length)
    const [start, finish] = j.timing
    expect(j.gates[start.gate].distance).toBeGreaterThan(40)
    expect(j.total_distance_m - j.gates[finish.gate].distance).toBeGreaterThan(140)
    expect(j.pacenotes.tokens.map((t: { kind: string; direction: string | null }) => [t.kind, t.direction])).toEqual([['corner', 'left'], ['finish', null]])
    // yendo al este, el borde izquierdo queda al norte (z menor)
    expect(j.gates[5].left[2]).toBeLessThan(j.gates[5].right[2])
    const view = new DataView(stage.collision.buffer)
    expect(view.getUint32(8, true)).toBe(stage.collision.length)
    const gltf = JSON.parse(new TextDecoder().decode(stage.collision.subarray(20, 20 + view.getUint32(12, true))))
    expect(gltf.materials.map((m: { name: string }) => m.name)).toEqual(['GD0+', 'GRS+'])
  })
  it('nombres raros dan siempre un identificador válido', () => {
    expect(acrId('¡¡!!')).toBe('RlTramo')
  })
})
