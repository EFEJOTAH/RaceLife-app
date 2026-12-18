import { describe, expect, it } from 'vitest'
import { addFix, type Fix, type GpsTrip } from './gps'

const fix = (lat: number, ts: number, accuracy = 5): Fix => ({ lat, lon: 0, accuracy, ts })
const run = (fixes: Fix[]) => fixes.reduce<GpsTrip>((t, f) => addFix(t, f), { km: 0 })

describe('addFix', () => {
  it('suma la distancia entre puntos buenos (0,01° ≈ 1,11 km)', () => {
    expect(run([fix(0, 0), fix(0.01, 60_000)]).km).toBeCloseTo(1.11, 1)
  })
  it('ignora puntos imprecisos', () => {
    expect(run([fix(0, 0), fix(0.01, 60_000, 80)]).km).toBe(0)
  })
  it('ignora el ruido estando parado', () => {
    expect(run([fix(0, 0), fix(0.00002, 1_000), fix(0.00003, 2_000)]).km).toBe(0)
  })
  it('ignora saltos imposibles', () => {
    expect(run([fix(0, 0), fix(0.1, 1_000)]).km).toBe(0)
  })
})

describe('avgKmh', () => {
  it('km entre horas, y 0 al principio', async () => {
    const { avgKmh } = await import('./gps')
    expect(avgKmh(30, 3_600_000)).toBeCloseTo(30)
    expect(avgKmh(1, 120_000)).toBeCloseTo(30)
    expect(avgKmh(1, 2000)).toBe(0)
  })
})
