import { expect, test } from 'vitest'
import { mapOffset, toLatLon } from './gameMap'

test('el origen de ATS es el origen de su proyección', () => {
  const [lat, lon] = toLatLon('ATS', 0, 0)
  expect(lat).toBeCloseTo(39, 6)
  expect(lon).toBeCloseTo(-96, 6)
})

test('ETS2 aplica su desplazamiento', () => {
  const [lat, lon] = toLatLon('ETS2', 16660, 4150)
  expect(lat).toBeCloseTo(50, 6)
  expect(lon).toBeCloseTo(15, 6)
})

test('x crece al este y z al sur', () => {
  const [lat, lon] = toLatLon('ATS', 10000, 10000)
  expect(lon).toBeGreaterThan(-96)
  expect(lat).toBeLessThan(39)
})

test('mapOffset: píxeles web Mercator', () => {
  const [x, y] = mapOffset([0, 0], [0, 360 / 512], 0)
  expect(x).toBeCloseTo(1)
  expect(y).toBeCloseTo(0)
  expect(mapOffset([45, 4], [45.1, 4], 10)[1]).toBeLessThan(0)
})
