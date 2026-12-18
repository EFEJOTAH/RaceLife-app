import { expect, test } from 'vitest'
import { balance, gripBySpeed } from './handling'
import { review, sessionsOf } from './sessionStats'
import type { LapProfile } from './profile'
import type { LapTrace } from '../domain/types'

// círculo de 100 m de radio a 100 km/h: unos 0,79 g laterales todo el rato
function circle(steer: (i: number) => number): LapProfile {
  const n = 120, step = 5
  const idx = Array.from({ length: n }, (_, i) => i)
  return {
    step, length: (n - 1) * step,
    x: idx.map((i) => 100 * Math.cos((i * step) / 100)), z: idx.map((i) => 100 * Math.sin((i * step) / 100)),
    t: idx.map((i) => (i * step / (100 / 3.6)) * 1000),
    speed: idx.map(() => 100), gas: idx.map(() => 0.5), brake: idx.map(() => 0), gear: idx.map(() => 3),
    steer: idx.map(steer),
  }
}

test('volante constante en curva constante: neutro', () => {
  expect(balance(circle(() => 0.2))!.slice(10, 110).every((v) => v === 0)).toBe(true)
})
test('más volante para la misma curva es subviraje; menos, sobreviraje', () => {
  const b = balance(circle((i) => (i >= 40 && i < 55 ? 0.32 : i >= 80 && i < 92 ? 0.08 : 0.2)))!
  expect(b[47]).toBeGreaterThan(30)
  expect(b[86]).toBeLessThan(-30)
})
test('sin volante no se inventa nada', () => {
  expect(balance(circle(() => 0))).toBeUndefined()
})
test('agarre por velocidad', () => {
  const g = gripBySpeed(circle(() => 0.2))
  expect(g).toHaveLength(1)
  expect(g[0].kmh).toBe(110)
  expect(g[0].g).toBeGreaterThan(0.5)
})

const lap = (id: string, ms: number, at: number, t: number[], v0 = 150): LapTrace => ({ id, activityId: 'a', lap: at, circuitId: 'c', vehicleId: 'v', ms, date: '2026-12-17', at, profile: { step: 5, length: 15, t, speed: [v0, 150, 150, 150], gas: [], brake: [], steer: [], gear: [], x: [], z: [] } })

test('sesión: mejor, óptima por tercios, media y regularidad', () => {
  const [s] = sessionsOf([lap('out', 140_000, 1, [0, 50_000, 95_000, 140_000], 10), lap('a', 100_000, 2, [0, 30_000, 66_000, 100_000]), lap('b', 102_000, 3, [0, 34_000, 67_000, 102_000])])
  expect(s.best?.id).toBe('a')
  expect(s.valid).toHaveLength(2)
  expect(s.optimalMs).toBe(30_000 + 33_000 + 34_000)
  expect(s.meanMs).toBe(101_000)
  expect(s.spreadMs).toBe(1000)
  expect(review(s, String).next).toContain('97000')
})
test('sesión sin vueltas lanzadas', () => {
  const [s] = sessionsOf([lap('out', 140_000, 1, [0, 50_000, 95_000, 140_000], 10)])
  expect(s.best).toBeUndefined()
  expect(review(s, String).good).toEqual([])
})
