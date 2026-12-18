import { describe, expect, test } from 'vitest'
import { activityTiming, timingClass } from './timing'
import type { Activity } from './types'

const act = (o: Partial<Activity>): Activity => ({ id: 'a', vehicleId: 'v1', date: '2026-11-18', kind: 'circuit', circuitId: 'c1', updatedAt: 1, ...o })

describe('timingClass', () => {
  test('morado si es el mejor de todos, verde si es tu mejor, amarillo si no', () => {
    expect(timingClass(50000, 50000, 50000)).toBe('purple')
    expect(timingClass(52000, 52000, 50000)).toBe('green')
    expect(timingClass(55000, 52000, 50000)).toBe('yellow')
  })
})

describe('activityTiming', () => {
  const acts = [
    act({ id: '1', vehicleId: 'v1', lapTimes: [52000, 53000], laps: 2 }),
    act({ id: '2', vehicleId: 'v2', lapTimes: [50000], laps: 1 }),
    act({ id: '3', vehicleId: 'v1', lapTimes: [55000], laps: 1 }),
  ]
  test('compara con el mejor del vehículo y con el mejor de todos en ese circuito', () => {
    expect(activityTiming(acts[1], acts)).toEqual({ ms: 50000, cls: 'purple' })
    expect(activityTiming(acts[0], acts)).toEqual({ ms: 52000, cls: 'green' })
    expect(activityTiming(acts[2], acts)).toEqual({ ms: 55000, cls: 'yellow' })
  })
  test('no mezcla circuitos distintos', () => {
    const other = act({ id: '4', circuitId: 'c2', lapTimes: [70000], laps: 1 })
    expect(activityTiming(other, [...acts, other])).toEqual({ ms: 70000, cls: 'purple' })
  })
  test('sin circuito o sin tiempos no hay color', () => {
    expect(activityTiming(act({ circuitId: undefined, lapTimes: [1000], laps: 1 }), acts)).toBeUndefined()
    expect(activityTiming(act({}), acts)).toBeUndefined()
  })
})
