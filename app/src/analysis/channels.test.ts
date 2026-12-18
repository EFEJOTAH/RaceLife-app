import { describe, expect, it } from 'vitest'
import { gForces, rangeStats } from './channels'
import type { LapProfile } from './profile'

const profile = (x: number[], z: number[], speed: number[], t: number[]): LapProfile => ({ step: 5, length: x.length * 5, x, z, speed, t, gas: [], brake: [], steer: [], gear: [] })

describe('gForces', () => {
  it('en una curva de 100 m de radio a 72 km/h salen v²/r y nada de longitudinal, también al cruzar los ±180°', () => {
    const n = 130 // más de una vuelta al círculo
    const angle = (i: number) => (i * 5) / 100
    const idx = Array.from({ length: n }, (_, i) => i)
    const g = gForces(profile(idx.map((i) => 100 * Math.cos(angle(i))), idx.map((i) => 100 * Math.sin(angle(i))), idx.map(() => 72), idx.map((i) => i * 250)))
    for (const v of g.lat.slice(5, -5)) expect(v).toBeCloseTo(20 ** 2 / 100 / 9.81, 1)
    expect(Math.max(...g.lon.map(Math.abs))).toBe(0)
  })

  it('acelerando en recta hay G longitudinal positiva y ninguna lateral; sin tiempo, cero', () => {
    const idx = Array.from({ length: 20 }, (_, i) => i)
    const g = gForces(profile(idx.map((i) => i * 5), idx.map(() => 0), idx.map((i) => 36 + i * 9), idx.map((i) => i * 250)))
    expect(g.lon[10]).toBeCloseTo(10 / 9.81, 1) // 2,5 m/s cada 0,25 s
    expect(g.lat[10]).toBe(0)
    expect(gForces(profile([0, 5], [0, 0], [10, 20], [0, 0])).lon).toEqual([0, 0])
  })
})

it('rangeStats mira solo el tramo pedido', () => {
  expect(rangeStats([1, 9, 3, 5, 100], 1, 3)).toEqual({ min: 3, max: 9, avg: 17 / 3 })
})
