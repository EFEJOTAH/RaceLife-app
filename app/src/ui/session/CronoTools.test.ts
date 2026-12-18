import { describe, expect, it } from 'vitest'
import { toLocal } from '../../domain/gpsLap'
import type { LapTrace } from '../../domain/types'
import { shiftLaps } from './CronoTools'

describe('shiftLaps (ajustar la línea de la tanda)', () => {
  const lap = (id: string, origin?: [number, number]) =>
    ({ id, profile: { x: [0, 10], z: [0, 5], origin } }) as unknown as LapTrace

  it('mueve todas las vueltas los mismos metros sin tocar su forma', () => {
    const moved = shiftLaps([lap('a', [40.6, -3.58]), lap('b', [40.61, -3.57])], 3, -2)
    for (const [i, o] of ([[40.6, -3.58], [40.61, -3.57]] as const).entries()) {
      const d = toLocal(o as [number, number], moved[i].profile.origin![0], moved[i].profile.origin![1])
      expect(d.x).toBeCloseTo(3, 3)
      expect(d.z).toBeCloseTo(-2, 3)
      expect(moved[i].profile.x).toEqual([0, 10])
    }
  })

  it('deja igual una vuelta sin GPS (de simulador)', () => {
    const sim = lap('s')
    expect(shiftLaps([sim], 5, 5)[0]).toBe(sim)
  })
})
