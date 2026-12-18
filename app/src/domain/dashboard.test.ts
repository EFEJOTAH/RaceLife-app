import { describe, expect, test } from 'vitest'
import { categoryShare, circuitCoverage, kindShare, lapCount, percent, progressVsBest, simulatorShare } from './dashboard'
import type { Activity, Circuit, Vehicle } from './types'

let n = 0
const veh = (o: Partial<Vehicle> = {}): Vehicle => ({ id: `v${++n}`, make: 'Seat', model: 'Ibiza', type: 'real', updatedAt: 1, ...o })
const act = (o: Partial<Activity> = {}): Activity => ({ id: `a${++n}`, vehicleId: 'v1', date: '2026-11-01', kind: 'road', updatedAt: 1, ...o })
const circuit = (id: string): Circuit => ({ id, name: id, kind: 'circuit', updatedAt: 1 })

describe('percent', () => {
  test('redondea y no divide por cero', () => {
    expect(percent(1, 3)).toBe(33)
    expect(percent(2, 3)).toBe(67)
    expect(percent(5, 0)).toBe(0)
    expect(percent(0, 10)).toBe(0)
    expect(percent(10, 10)).toBe(100)
  })
})

describe('categoryShare', () => {
  const list = [
    veh({ category: 'car' }), veh({ category: 'Coche' }), veh({ category: 'Drift' }), veh({ category: 'Rally' }), veh({}),
  ]

  test('reparto del garaje: «car» y «Coche» son la misma categoría, ordenado de más a menos', () => {
    const r = categoryShare(list, 10)
    expect(r[0]).toEqual({ label: 'Coche', count: 2, pct: 40 })
    expect(r.map((x) => x.label)).toContain('Sin categoría')
    expect(r.reduce((s, x) => s + x.count, 0)).toBe(5)
  })

  test('solo las N primeras', () => {
    expect(categoryShare(list, 2)).toHaveLength(2)
  })

  test('garaje vacío no da nada', () => {
    expect(categoryShare([], 3)).toEqual([])
  })
})

describe('simulatorShare', () => {
  test('cuenta cada vehículo en cada uno de sus simuladores, sobre los vehículos que tienen alguno', () => {
    const list = [veh({ simulators: ['Assetto Corsa', 'BeamNG'] }), veh({ simulators: ['assetto corsa'] }), veh({})]
    expect(simulatorShare(list, 5)).toEqual([
      { label: 'Assetto Corsa', count: 2, pct: 100 },
      { label: 'BeamNG', count: 1, pct: 50 },
    ])
  })

  test('sin simuladores no hay reparto', () => {
    expect(simulatorShare([veh({})], 5)).toEqual([])
  })
})

describe('kindShare', () => {
  test('reparto de actividades por tipo', () => {
    const r = kindShare([act({ kind: 'road' }), act({ kind: 'road' }), act({ kind: 'circuit' })])
    expect(r[0]).toMatchObject({ label: 'Carretera', count: 2, pct: 67 })
    expect(r[1]).toMatchObject({ label: 'Circuito', count: 1, pct: 33 })
  })
})

describe('circuitCoverage', () => {
  test('circuitos en los que has rodado sobre el total de circuitos', () => {
    const acts = [act({ circuitId: 'a' }), act({ circuitId: 'a' }), act({ circuitId: 'b' }), act({})]
    expect(circuitCoverage([circuit('a'), circuit('b'), circuit('c'), circuit('d')], acts)).toEqual({ driven: 2, total: 4, pct: 50 })
  })

  test('un circuito borrado que aún figura en una actividad no cuenta', () => {
    expect(circuitCoverage([circuit('a')], [act({ circuitId: 'zzz' })])).toEqual({ driven: 0, total: 1, pct: 0 })
  })

  test('sin circuitos todo es 0', () => {
    expect(circuitCoverage([], [])).toEqual({ driven: 0, total: 0, pct: 0 })
  })
})

describe('lapCount', () => {
  test('suma las vueltas con tiempo apuntado', () => {
    expect(lapCount([act({ lapTimes: [1000, 2000], laps: 2 }), act({ lapTimes: [3000], laps: 1 }), act({ laps: 9 })])).toBe(3)
  })
})

describe('progressVsBest', () => {
  test('el último mes frente al mejor de la serie', () => {
    expect(progressVsBest([{ km: 100 }, { km: 400 }, { km: 100 }])).toEqual({ pct: 25, best: 400, current: 100 })
  })

  test('si el último mes es el mejor, 100 %', () => {
    expect(progressVsBest([{ km: 10 }, { km: 50 }]).pct).toBe(100)
  })

  test('sin actividad todo es 0', () => {
    expect(progressVsBest([{ km: 0 }, { km: 0 }])).toEqual({ pct: 0, best: 0, current: 0 })
    expect(progressVsBest([])).toEqual({ pct: 0, best: 0, current: 0 })
  })
})

import { circuitsWithTimes, pilotLevel } from './dashboard'

describe('pilotLevel', () => {
  test('un nivel cada 500 km, con lo que llevas dentro del nivel', () => {
    expect(pilotLevel(0)).toEqual({ level: 1, into: 0, size: 500, pct: 0 })
    expect(pilotLevel(750)).toEqual({ level: 2, into: 250, size: 500, pct: 50 })
    expect(pilotLevel(1000)).toEqual({ level: 3, into: 0, size: 500, pct: 0 })
  })

  test('valores raros no rompen nada', () => {
    expect(pilotLevel(-5).level).toBe(1)
    expect(pilotLevel(Number.NaN).level).toBe(1)
  })
})

describe('circuitsWithTimes', () => {
  test('circuitos con al menos una actividad con tiempos, sobre los circuitos recorridos', () => {
    const acts = [
      act({ circuitId: 'a', lapTimes: [1000] }),
      act({ circuitId: 'b' }),
      act({ circuitId: 'zzz', lapTimes: [1000] }),
    ]
    expect(circuitsWithTimes([circuit('a'), circuit('b'), circuit('c')], acts)).toEqual({ withTimes: 1, driven: 2, pct: 50 })
  })

  test('sin actividad todo es 0', () => {
    expect(circuitsWithTimes([], [])).toEqual({ withTimes: 0, driven: 0, pct: 0 })
  })
})
