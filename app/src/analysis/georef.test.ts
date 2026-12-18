import { expect, test } from 'vitest'
import { georeference, tilesFor } from './georef'

const lat0 = -33.44, lon0 = 149.56
const R = 6378137, rad = Math.PI / 180, k = Math.cos(lat0 * rad)
// un circuito asimétrico, en metros [este, sur]
const real = Array.from({ length: 300 }, (_, i): [number, number] => {
  const q = (i / 300) * 2 * Math.PI, r = 500 + 140 * Math.cos(q) + 90 * Math.sin(2 * q) + 60 * Math.cos(3 * q)
  return [r * Math.cos(q) * 1.5, r * Math.sin(q)]
})
const trace = real.map(([e, s]): [number, number] => [lat0 - s / (rad * R), lon0 + e / (rad * R * k)])

test.each([['girada', 1], ['girada y en espejo', -1]])('encaja una vuelta %s', (_name, mirror) => {
  // lo que daría el juego: otro origen, otro giro, otro punto de salida
  const game = [...real.slice(70), ...real.slice(0, 70)].map(([e, s]) => [e * Math.cos(1) - s * Math.sin(1) + 4000, (e * Math.sin(1) + s * Math.cos(1) - 900) * mirror])
  const g = georeference({ x: game.map((p) => p[0]), z: game.map((p) => p[1]) }, trace)!
  expect(g).toBeDefined()
  const [e, s] = g.place(game[0][0], game[0][1])
  // lat0/lon0 del resultado es el primer punto del trazado
  expect(Math.hypot(e - (real[70][0] - real[0][0]), s - (real[70][1] - real[0][1]))).toBeLessThan(25)
})
test('una vuelta deformada por el juego acaba sobre el asfalto', () => {
  const game = real.map(([e, s], i) => [e + 18 * Math.sin((i / 300) * 6 * Math.PI), s + 18 * Math.cos((i / 300) * 4 * Math.PI)])
  const g = georeference({ x: game.map((p) => p[0]), z: game.map((p) => p[1]) }, trace)!
  const far = game.map(([x, z]) => {
    const [e, s] = g.place(x, z)
    return Math.min(...real.map((q) => Math.hypot(e + real[0][0] - q[0], s + real[0][1] - q[1])))
  }).sort((a, b) => a - b)
  expect(far[Math.floor(far.length * 0.9)]).toBeLessThan(8)
})
test('otro circuito no encaja', () => {
  const line = Array.from({ length: 300 }, (_, i) => i * 10)
  expect(georeference({ x: line, z: line.map(() => 0) }, trace)).toBeUndefined()
})
test('las fotos cubren el rectángulo sin pasarse del máximo', () => {
  const tiles = tilesFor({ lat0, lon0 }, -800, 800, -600, 600, 60)
  expect(tiles.length).toBeGreaterThan(3)
  expect(tiles.length).toBeLessThanOrEqual(60)
  expect(Math.min(...tiles.map((t) => t.x))).toBeLessThanOrEqual(-800)
  expect(Math.max(...tiles.map((t) => t.x + t.w))).toBeGreaterThanOrEqual(800)
  expect(Math.min(...tiles.map((t) => t.z))).toBeLessThanOrEqual(-600)
  expect(Math.max(...tiles.map((t) => t.z + t.h))).toBeGreaterThanOrEqual(600)
})
