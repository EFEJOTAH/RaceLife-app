import { expect, test } from 'vitest'
import { momentAt } from './replay'
import type { LapProfile } from './profile'

const p: LapProfile = { step: 10, length: 20, t: [0, 1000, 2000], x: [0, 10, 20], z: [0, 0, 0], speed: [100, 200, 300], gas: [0, 1, 1], brake: [1, 0, 0], steer: [0, 0, 0], gear: [2, 3, 4] }

test('interpola entre muestras', () => {
  const m = momentAt(p, 500)
  expect(m.x).toBe(5)
  expect(m.kmh).toBe(150)
  expect(m.gear).toBe(2)
  expect(m.heading).toBeCloseTo(Math.PI / 2)
})
test('fuera de la vuelta se queda en los extremos', () => {
  expect(momentAt(p, -50).x).toBe(0)
  expect(momentAt(p, 99_000).x).toBe(20)
})
