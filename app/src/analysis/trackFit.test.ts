import { expect, test } from 'vitest'
import { traceFromRoads } from './trackFit'
import { georeference } from './georef'

const R = 6378137, RAD = Math.PI / 180, lat0 = 51.35, lon0 = 0.26
const geo = (x: number, y: number): [number, number] => [lat0 - y / (RAD * R), lon0 + x / (RAD * R * Math.cos(lat0 * RAD))]
const line = (pts: [number, number][]) => pts.flatMap((a, i) => {
  const b = pts[(i + 1) % pts.length], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5)
  return Array.from({ length: n }, (_, j): [number, number] => [a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n])
})
// circuito largo con un atajo por el medio: la vuelta corta es solo una parte
const short = line([[0, 0], [600, 0], [600, 250], [380, 250], [300, 370], [0, 300]])
const far: [number, number][] = [[600, 250], [950, 420], [900, 900], [350, 800], [300, 370]]
const lap = { x: short.map(([x, y]) => Math.cos(1) * x - Math.sin(1) * y + 40), z: short.map(([x, y]) => Math.sin(1) * x + Math.cos(1) * y - 90) }
const roads = [[...short, short[0]].map(([x, y]) => geo(x, y)), far.map(([x, y]) => geo(x, y))]

test('encuentra la variante corta dentro del circuito largo', () => {
  const trace = traceFromRoads(lap, roads)!
  expect(trace).toBeDefined()
  expect(georeference(lap, trace)).toBeDefined()
})
test('un asfalto que no se parece no cuela', () => {
  expect(traceFromRoads(lap, [[geo(0, 0), geo(2500, 0)]])).toBeUndefined()
})
