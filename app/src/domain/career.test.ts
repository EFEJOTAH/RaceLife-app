import { describe, expect, it } from 'vitest'
import { career, highlights } from './career'
import type { Activity } from './types'

const act = (over: Partial<Activity>): Activity => ({ id: 'a', vehicleId: 'v', date: '2026-01-01', kind: 'circuit', updatedAt: 0, ...over }) as Activity

describe('career', () => {
  it('empieza en nivel 1 sin actividades', () => {
    const c = career([])
    expect([c.level, c.xp, c.toNext, c.licence]).toEqual([1, 0, 500, 'Novato'])
    expect([c.progress, c.stats]).toEqual([0, { km: 0, min: 0, laps: 0, circuits: 0 }])
  })

  it('suma XP de kilómetros, minutos y vueltas y sube de nivel justo en el umbral', () => {
    const c = career([act({ distanceKm: 30, durationMin: 30, lapTimes: [1000], circuitId: 'c' })])
    expect(c.parts).toEqual({ km: 300, min: 150, laps: 50 })
    expect([c.level, c.toNext]).toEqual([2, 1000])
  })

  it('da las cifras del inicio y lo avanzado dentro del nivel', () => {
    const c = career([act({ distanceKm: 100, durationMin: 60, lapTimes: [1000, 1100], circuitId: 'c' })])
    expect(c.stats).toEqual({ km: 100, min: 60, laps: 2, circuits: 1 })
    // 1400 XP: nivel 2 (de 500 a 1500)
    expect(c.progress).toBeCloseTo(0.9)
  })

  it('saca la mejor vuelta, la velocidad máxima y el circuito más repetido', () => {
    expect(highlights([])).toEqual({ best: undefined, topKmh: undefined, favouriteId: undefined })
    const h = highlights([
      act({ circuitId: 'spa', lapTimes: [2000, 1900], maxKmh: 240 }),
      act({ circuitId: 'monza', lapTimes: [1800], maxKmh: 310 }),
      act({ circuitId: 'spa' }),
    ])
    expect(h).toEqual({ best: { ms: 1800, circuitId: 'monza' }, topKmh: 310, favouriteId: 'spa' })
  })
})
