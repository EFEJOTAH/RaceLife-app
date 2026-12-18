import { describe, expect, test } from 'vitest'
import { topSpeedKmh } from './speed'
import type { Activity, LapTrace } from './types'

const act = (o: Partial<Activity>): Activity => ({ id: 'a', vehicleId: 'v1', date: '2026-01-01', kind: 'circuit', updatedAt: 1, ...o }) as Activity
const trace = (vehicleId: string, speed: number[]): LapTrace => ({ id: 't', activityId: 'a', lap: 1, circuitId: 'c', vehicleId, ms: 1, date: '2026-01-01', at: 1, profile: { speed } }) as unknown as LapTrace

describe('topSpeedKmh', () => {
  test('la mayor de las actividades del coche', () => {
    expect(topSpeedKmh('v1', [act({ maxKmh: 180.4 }), act({ maxKmh: 212.6 }), act({ vehicleId: 'v2', maxKmh: 300 })])).toBe(213)
  })
  test('usa también los datos de las vueltas antiguas, sin velocidad guardada', () => {
    expect(topSpeedKmh('v1', [act({})], [trace('v1', [90, 241.2, 130]), trace('v2', [400])])).toBe(241)
  })
  test('sin ningún dato no hay velocidad', () => {
    expect(topSpeedKmh('v1', [act({ distanceKm: 10 })])).toBeUndefined()
  })
})
