import { describe, expect, test } from 'vitest'
import { circuitReport } from './circuitStats'
import type { Activity, Vehicle } from './types'

let n = 0
const act = (o: Partial<Activity> = {}): Activity => ({
  id: `a${++n}`, vehicleId: 'vr', date: '2026-11-17', kind: 'circuit', circuitId: 'c1', updatedAt: n, ...o,
})
const veh = (o: Partial<Vehicle> = {}): Vehicle => ({
  id: 'vr', make: 'Seat', model: 'Ibiza', category: 'car', type: 'real', updatedAt: 1, ...o,
})
const vehicles = [veh(), veh({ id: 'vv', make: 'Ferrari', model: '296', type: 'virtual' })]
const laps = (times: number[], o: Partial<Activity> = {}) => act({ lapTimes: times, laps: times.length, ...o })

describe('circuitReport', () => {
  test('sin actividades: todo vacío, sin NaN', () => {
    const r = circuitReport('c1', [], vehicles)
    expect(r.real).toEqual({ laps: 0 })
    expect(r.virtual).toEqual({ laps: 0 })
    expect(r.rows).toEqual([])
    expect(r.progress).toEqual({ real: [], virtual: [] })
  })

  test('con actividades sin tiempos tampoco hay NaN', () => {
    const r = circuitReport('c1', [act(), act({ vehicleId: 'vv' })], vehicles)
    expect(r.real).toEqual({ laps: 0 })
    expect(r.virtual).toEqual({ laps: 0 })
    expect(Object.values(r.real).every((v) => !Number.isNaN(v))).toBe(true)
  })

  test('solo tiempos de un coche real: virtual queda vacío', () => {
    const r = circuitReport('c1', [laps([81000, 83000])], vehicles)
    expect(r.real).toEqual({ laps: 2, best: 81000, average: 82000 })
    expect(r.virtual).toEqual({ laps: 0 })
  })

  test('real y virtual son independientes y nunca se mezclan', () => {
    const r = circuitReport('c1', [laps([81000, 83000]), laps([70000], { vehicleId: 'vv' })], vehicles)
    expect(r.real).toEqual({ laps: 2, best: 81000, average: 82000 })
    expect(r.virtual).toEqual({ laps: 1, best: 70000, average: 70000 })
    const byTime = (ms: number) => r.rows.find((row) => row.timeMs === ms)!
    expect(byTime(81000)).toMatchObject({ type: 'real', best: true })
    expect(byTime(83000)).toMatchObject({ type: 'real', best: false })
    expect(byTime(70000)).toMatchObject({ type: 'virtual', best: true })
  })

  test('los empates en el mejor tiempo se marcan todos', () => {
    const r = circuitReport('c1', [laps([80000, 80000, 81000])], vehicles)
    expect(r.rows.filter((row) => row.best).map((row) => row.lap).sort()).toEqual([1, 2])
  })

  test('la media se redondea a milisegundos enteros', () => {
    const r = circuitReport('c1', [laps([1000, 1001, 1001])], vehicles)
    expect(r.real.average).toBe(1001)
  })

  test('las vueltas se numeran desde 1 y las filas salen de la más rápida a la más lenta; a igual tiempo, la más reciente', () => {
    const old = laps([91000, 84000], { date: '2026-11-10', updatedAt: 1 })
    const midA = laps([85000], { date: '2026-11-12', updatedAt: 5 })
    const midB = laps([84000], { date: '2026-11-12', updatedAt: 9 })
    const r = circuitReport('c1', [old, midA, midB], vehicles)
    expect(r.rows.map((row) => [row.activityId, row.lap])).toEqual([
      [midB.id, 1], [old.id, 2], [midA.id, 1], [old.id, 1],
    ])
  })

  test('progress: un punto por actividad con su mejor tiempo, por fecha ascendente y por tipo', () => {
    const a = laps([83000, 84000], { date: '2026-11-10' })
    const b = laps([80000, 82000], { date: '2026-11-12' })
    const v = laps([70000], { date: '2026-11-11', vehicleId: 'vv' })
    const r = circuitReport('c1', [b, v, a], vehicles)
    expect(r.progress.real).toEqual([
      { date: '2026-11-10', activityId: a.id, bestMs: 83000 },
      { date: '2026-11-12', activityId: b.id, bestMs: 80000 },
    ])
    expect(r.progress.virtual).toEqual([{ date: '2026-11-11', activityId: v.id, bestMs: 70000 }])
  })

  test('se ignoran otros circuitos, actividades sin circuito y vehículos desconocidos', () => {
    const mine = laps([81000])
    const r = circuitReport(
      'c1',
      [mine, laps([50000], { circuitId: 'c2' }), laps([50000], { circuitId: undefined }), laps([50000], { vehicleId: 'zzz' })],
      vehicles,
    )
    expect(r.real).toEqual({ laps: 1, best: 81000, average: 81000 })
    expect(r.rows).toHaveLength(1)
  })
})
