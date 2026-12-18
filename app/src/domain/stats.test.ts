import { describe, expect, test } from 'vitest'
import {
  bucketKey, byMake, byVehicle, filterActivities, missingNote, monthlySeries, mostUsedVehicle, series, splitByVehicleType, totals,
} from './stats'
import type { Activity, Vehicle } from './types'

let n = 0
const act = (o: Partial<Activity> = {}): Activity => ({
  id: `a${++n}`, vehicleId: 'v1', date: '2026-11-17', kind: 'road', updatedAt: 1, ...o,
})
const veh = (o: Partial<Vehicle> = {}): Vehicle => ({
  id: 'v1', make: 'Seat', model: 'Ibiza', category: 'car', type: 'real', updatedAt: 1, ...o,
})

describe('totals', () => {
  test('suma km, horas y vueltas y cuenta lo que falta', () => {
    const t = totals([
      act({ distanceKm: 100, durationMin: 60, laps: 5 }),
      act({ distanceKm: 50, durationMin: 30 }),
      act({ durationMin: 30 }),
    ])
    expect(t).toEqual({ count: 3, km: 150, hours: 2, laps: 5, stages: 0, missingDistance: 1, missingDuration: 0 })
  })

  test('sin actividades todo es 0, sin NaN', () => {
    expect(totals([])).toEqual({ count: 0, km: 0, hours: 0, laps: 0, stages: 0, missingDistance: 0, missingDuration: 0 })
  })

  test('lo hecho en un tramo cuenta como etapas completadas y no como vueltas', () => {
    const acts = [
      { id: 'a', vehicleId: 'v1', date: '2026-01-01', kind: 'circuit', circuitId: 'tramo', laps: 2, lapTimes: [1, 2], updatedAt: 1 },
      { id: 'b', vehicleId: 'v1', date: '2026-01-02', kind: 'circuit', circuitId: 'pista', laps: 4, updatedAt: 1 },
    ] as Activity[]
    const t = totals(acts, new Set(['tramo']))
    expect(t.stages).toBe(2)
    expect(t.laps).toBe(4)
  })

  test('una actividad sin duración se cuenta como faltante, no como NaN', () => {
    const t = totals([act({ distanceKm: 10 })])
    expect(t.hours).toBe(0)
    expect(t.missingDuration).toBe(1)
  })
})

describe('missingNote', () => {
  const t = (missingDistance: number, missingDuration: number) =>
    ({ ...totals([]), missingDistance, missingDuration })
  test('sin datos faltantes no hay aviso', () => expect(missingNote(t(0, 0))).toBeUndefined())
  test('solo distancia', () => expect(missingNote(t(2, 0))).toBe('2 sin distancia'))
  test('solo duración', () => expect(missingNote(t(0, 1))).toBe('1 sin duración'))
  test('ambas', () => expect(missingNote(t(2, 1))).toBe('2 sin distancia · 1 sin duración'))
})

describe('bucketKey', () => {
  test('día', () => expect(bucketKey('2026-11-16', 'day')).toBe('2026-11-16'))
  test('un lunes es el inicio de su semana', () => expect(bucketKey('2026-11-16', 'week')).toBe('2026-11-16'))
  test('un domingo pertenece a la semana del lunes anterior', () => {
    expect(bucketKey('2026-11-15', 'week')).toBe('2026-11-09')
  })
  test('la semana cruza el cambio de año', () => expect(bucketKey('2027-01-01', 'week')).toBe('2026-12-28'))
  test('mes y año', () => {
    expect(bucketKey('2026-12-31', 'month')).toBe('2026-12')
    expect(bucketKey('2026-12-31', 'year')).toBe('2026')
  })
})

describe('filterActivities', () => {
  const vehicles = [veh(), veh({ id: 'v2', category: 'truck' })]
  const acts = [
    act({ date: '2026-01-01' }),
    act({ date: '2026-06-15', vehicleId: 'v2', kind: 'circuit' }),
    act({ date: '2026-12-31', vehicleId: 'v2' }),
  ]
  test('sin filtros devuelve todo', () => expect(filterActivities(acts, vehicles, {})).toHaveLength(3))
  test('from y to son inclusivos', () => {
    expect(filterActivities(acts, vehicles, { from: '2026-01-01', to: '2026-06-15' })).toHaveLength(2)
    expect(filterActivities(acts, vehicles, { from: '2026-12-31' })).toHaveLength(1)
  })
  test('por vehículo, categoría y tipo', () => {
    expect(filterActivities(acts, vehicles, { vehicleId: 'v2' })).toHaveLength(2)
    expect(filterActivities(acts, vehicles, { category: 'truck' })).toHaveLength(2)
    expect(filterActivities(acts, vehicles, { category: 'Camión' })).toHaveLength(2) // el nombre escrito vale igual que el antiguo
    expect(filterActivities(acts, vehicles, { category: 'Drift' })).toHaveLength(0)
    expect(filterActivities(acts, vehicles, { kind: 'circuit' })).toHaveLength(1)
  })
})

describe('agrupaciones', () => {
  const vehicles = [veh(), veh({ id: 'v2', type: 'virtual' })]
  const acts = [
    act({ distanceKm: 10, durationMin: 60 }),
    act({ vehicleId: 'v2', distanceKm: 300, durationMin: 120 }),
    act({ vehicleId: 'v2', distanceKm: 100 }),
  ]
  test('splitByVehicleType separa real de virtual', () => {
    const s = splitByVehicleType(acts, vehicles)
    expect(s.real.km).toBe(10)
    expect(s.virtual.km).toBe(400)
    expect(s.virtual.count).toBe(2)
  })
  test('byVehicle ordena por km descendente', () => {
    expect(byVehicle(acts, vehicles).map((r) => r.vehicleId)).toEqual(['v2', 'v1'])
  })
  test('series agrupa por mes, ordena y suma', () => {
    const s = series(
      [
        act({ date: '2026-11-20', distanceKm: 5, durationMin: 30 }),
        act({ date: '2026-10-02', distanceKm: 7 }),
        act({ date: '2026-11-01', distanceKm: 3, durationMin: 30 }),
      ],
      'month',
    )
    expect(s).toEqual([
      { key: '2026-10', km: 7, hours: 0, count: 1 },
      { key: '2026-11', km: 8, hours: 1, count: 2 },
    ])
  })
})

describe('byMake', () => {
  const vehicles = [veh(), veh({ id: 'v2', model: 'Leon' }), veh({ id: 'v3', make: 'SEAT', model: 'Arona' }), veh({ id: 'v4', make: 'Ford', model: 'Focus' })]

  test('suma por marca (sin distinguir mayúsculas), la que más actividades tiene primero', () => {
    const acts = [
      act({ vehicleId: 'v1', distanceKm: 10 }), act({ vehicleId: 'v2', distanceKm: 20 }), act({ vehicleId: 'v3', distanceKm: 5 }),
      act({ vehicleId: 'v4', distanceKm: 500 }),
    ]
    expect(byMake(acts, vehicles)).toEqual([{ make: 'Seat', count: 3, km: 35 }, { make: 'Ford', count: 1, km: 500 }])
  })
  test('a igualdad de actividades gana la de más kilómetros; un vehículo borrado no cuenta', () => {
    const acts = [act({ vehicleId: 'v1', distanceKm: 5 }), act({ vehicleId: 'v4', distanceKm: 50 }), act({ vehicleId: 'borrado', distanceKm: 999 })]
    expect(byMake(acts, vehicles).map((m) => m.make)).toEqual(['Ford', 'Seat'])
  })
})

describe('mostUsedVehicle', () => {
  const vehicles = [veh(), veh({ id: 'v2', make: 'Ford', model: 'Focus' }), veh({ id: 'v3', make: 'Fiat', model: 'Panda' })]

  test('sin actividades no hay coche más usado', () => {
    expect(mostUsedVehicle([], vehicles)).toBeUndefined()
    expect(mostUsedVehicle([act()], [])).toBeUndefined()
  })

  test('gana el que tiene más actividades', () => {
    const acts = [act({ vehicleId: 'v2' }), act({ vehicleId: 'v2' }), act({ vehicleId: 'v1', distanceKm: 900 })]
    expect(mostUsedVehicle(acts, vehicles)).toMatchObject({ vehicle: { id: 'v2' }, count: 2 })
  })

  test('a igualdad de actividades gana el de más kilómetros, y luego el primero del garaje', () => {
    const km = [act({ vehicleId: 'v1', distanceKm: 10 }), act({ vehicleId: 'v2', distanceKm: 50 })]
    expect(mostUsedVehicle(km, vehicles)?.vehicle.id).toBe('v2')
    const same = [act({ vehicleId: 'v2' }), act({ vehicleId: 'v1' })]
    expect(mostUsedVehicle(same, vehicles)?.vehicle.id).toBe('v1')
  })

  test('las actividades de un vehículo que ya no existe no cuentan', () => {
    const acts = [act({ vehicleId: 'borrado' }), act({ vehicleId: 'borrado' }), act({ vehicleId: 'v3' })]
    expect(mostUsedVehicle(acts, vehicles)?.vehicle.id).toBe('v3')
  })

  test('devuelve también los km de ese vehículo', () => {
    const acts = [act({ vehicleId: 'v1', distanceKm: 10 }), act({ vehicleId: 'v1', distanceKm: 5 }), act({ vehicleId: 'v1' })]
    expect(mostUsedVehicle(acts, vehicles)).toMatchObject({ count: 3, km: 15 })
  })
})

describe('monthlySeries', () => {
  const now = new Date(2026, 10, 17) // 17 nov 2026

  test('los últimos n meses, con ceros donde no hay actividad y en orden', () => {
    const acts = [act({ date: '2026-11-02', distanceKm: 40 }), act({ date: '2026-09-30', distanceKm: 10 }), act({ date: '2026-11-20', distanceKm: 5 })]
    const r = monthlySeries(acts, 3, now)
    expect(r.map((x) => x.key)).toEqual(['2026-09', '2026-10', '2026-11'])
    expect(r.map((x) => x.km)).toEqual([10, 0, 45])
    expect(r.map((x) => x.count)).toEqual([1, 0, 2])
  })

  test('cruza el cambio de año', () => {
    expect(monthlySeries([], 3, new Date(2026, 0, 5)).map((x) => x.key)).toEqual(['2025-11', '2025-12', '2026-01'])
  })

  test('las actividades más antiguas que la ventana no se cuentan', () => {
    expect(monthlySeries([act({ date: '2025-01-01', distanceKm: 99 })], 2, now).every((x) => x.km === 0)).toBe(true)
  })
})
