import { expect, test } from 'vitest'
import { anchorsFor, corrected } from './georefFix'

const flat = { lat0: 51, lon0: 0, place: (x: number, z: number): [number, number] => [x, z] }

test('lleva la trazada hasta el ancla y no toca lo que queda lejos', () => {
  const lon = 5 / ((Math.PI / 180) * 6378137 * Math.cos((51 * Math.PI) / 180))
  const g = corrected(flat, [[0, 0, 51, lon]])
  expect(g.place(0, 0)[0]).toBeCloseTo(5, 2)
  expect(g.place(500, 500)).toEqual([500, 500])
})

test('solo hay anclas para Brands Indy', () => {
  expect(anchorsFor('Brands Hatch Indy').length).toBeGreaterThan(10)
  expect(anchorsFor('Mount Panorama GP')).toEqual([])
})
