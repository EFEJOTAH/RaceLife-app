import { expect, test } from 'vitest'
import { bestNudge, isAsphalt, type Mask } from './satFit'

// una pista ovalada de 12 m de ancho, y una vuelta que toca los dos bordes
const a = 160, b = 90
const mask: Mask = { w: 800, h: 600, x0: -200, z0: -150, res: 0.5, on: new Uint8Array(800 * 600) }
for (let t = 0; t < 2 * Math.PI; t += 0.0005) for (let o = -6; o <= 6; o += 0.3) {
  const x = (a + o) * Math.cos(t), z = (b + o) * Math.sin(t)
  mask.on[Math.round((z + 150) / 0.5) * 800 + Math.round((x + 200) / 0.5)] = 1
}
const lap = Array.from({ length: 400 }, (_, i): [number, number] => {
  const t = (i / 400) * 2 * Math.PI, o = 4.8 * Math.cos(4 * t)
  return [(a + o) * Math.cos(t), (b + o) * Math.sin(t)]
})

test('una vuelta corrida unos metros vuelve al asfalto sin deformarse', () => {
  const off = lap.map(([x, z]): [number, number] => [x + 7, z - 5])
  const n = bestNudge(off, [7, -5], mask)!
  expect(n.dx).toBeCloseTo(-7, -0.5)
  expect(n.dz).toBeCloseTo(5, -0.5)
  expect(Math.hypot(n.dx + 7, n.dz - 5)).toBeLessThan(2)
  expect(Math.abs(n.scale - 1)).toBeLessThan(0.01)
})
test('si no hay asfalto donde encajar, no se inventa nada', () => {
  expect(bestNudge(lap, [0, 0], { ...mask, on: new Uint8Array(mask.on.length) })).toBeUndefined()
})
test('hierba y grava no son asfalto', () => {
  expect(isAsphalt(110, 112, 115)).toBe(true)
  expect(isAsphalt(70, 110, 50)).toBe(false)
  expect(isAsphalt(190, 165, 120)).toBe(false)
})
