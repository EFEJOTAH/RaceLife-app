import { describe, expect, test } from 'vitest'
import { fuelPlan } from './fuel'
import { sessionRows, sessionStats } from './session'
import { streakStats } from './streaks'
import type { Activity } from './types'
import { validateActivity } from './validate'

const act = (o: Partial<Activity>): Activity => ({ id: 'a', vehicleId: 'v1', date: '2026-11-18', kind: 'circuit', circuitId: 'c1', updatedAt: 1, ...o })

describe('sessionRows / sessionStats', () => {
  const a = act({
    lapTimes: [100000, 98000, 99000],
    laps: 3,
    sectors: [
      [30000, 40000, 30000],
      [31000, 37000, 30000],
      [29000, 40000, 30000],
    ],
  })

  test('la mejor vuelta lleva diferencia 0 y el resto la diferencia con ella', () => {
    const rows = sessionRows(a)
    expect(rows.map((r) => r.lap)).toEqual([2, 3, 1]) // la mejor arriba
    expect(rows.map((r) => r.deltaMs)).toEqual([0, 1000, 2000])
    expect(rows.map((r) => r.best)).toEqual([true, false, false])
  })

  test('marca el mejor tiempo de cada sector entre todas las vueltas', () => {
    const rows = sessionRows(a)
    const lap = (n: number) => rows.find((r) => r.lap === n)!
    expect(lap(1).bestSector).toEqual([false, false, true]) // 30000 empata con los demás en S3
    expect(lap(2).bestSector).toEqual([false, true, true])
    expect(lap(3).bestSector).toEqual([true, false, true])
  })

  test('la vuelta óptima es la suma de los mejores sectores', () => {
    expect(sessionStats(a)).toMatchObject({ laps: 3, bestMs: 98000, avgMs: 99000, optimalMs: 29000 + 37000 + 30000 })
  })

  test('sin sectores no hay óptima ni marcas de sector', () => {
    const b = act({ lapTimes: [100000, 99000], laps: 2 })
    expect(sessionStats(b).optimalMs).toBeUndefined()
    expect(sessionRows(b)[0].bestSector).toEqual([])
  })

  test('el tiempo al volante es el de la actividad, o la suma de vueltas si no lo tiene', () => {
    expect(sessionStats(act({ lapTimes: [60000, 60000], laps: 2, durationMin: 5 })).driveMs).toBe(300000)
    expect(sessionStats(act({ lapTimes: [60000, 60000], laps: 2 })).driveMs).toBe(120000)
    expect(sessionStats(act({})).laps).toBe(0)
  })
})

describe('fuelPlan', () => {
  test('vueltas y litros para una carrera, con una vuelta de reserva', () => {
    // 30 min a 2:23.535 por vuelta = 12,5 → 13 vueltas; (13 + 1) × 2,61 = 36,54 L
    expect(fuelPlan({ fuelPerLap: 2.61, lapMs: 143535, raceMin: 30 })).toEqual({ laps: 13, litres: 36.54 })
  })
  test('la reserva se puede cambiar o quitar', () => {
    expect(fuelPlan({ fuelPerLap: 2, lapMs: 60000, raceMin: 10, reserveLaps: 0 })).toEqual({ laps: 10, litres: 20 })
    expect(fuelPlan({ fuelPerLap: 2, lapMs: 60000, raceMin: 10, reserveLaps: 2 })).toEqual({ laps: 10, litres: 24 })
  })
  test('con datos que faltan o no válidos no calcula', () => {
    expect(fuelPlan({ fuelPerLap: 0, lapMs: 60000, raceMin: 10 })).toBeUndefined()
    expect(fuelPlan({ fuelPerLap: 2, raceMin: 10 })).toBeUndefined()
    expect(fuelPlan({ fuelPerLap: 2, lapMs: 60000, raceMin: -5 })).toBeUndefined()
  })
})

describe('streakStats', () => {
  test('racha actual y mejor racha de días seguidos', () => {
    const acts = ['2026-11-10', '2026-11-11', '2026-11-12', '2026-11-15', '2026-11-17', '2026-11-18'].map((d, i) => act({ id: String(i), date: d }))
    const s = streakStats(acts, '2026-11-18')
    expect(s.bestStreak).toBe(3)
    expect(s.currentStreak).toBe(2) // 17 y 18
  })
  test('la racha actual sigue viva si el último día fue ayer, y se pierde si fue antes', () => {
    const acts = [act({ date: '2026-11-16' }), act({ id: 'b', date: '2026-11-17' })]
    expect(streakStats(acts, '2026-11-18').currentStreak).toBe(2)
    expect(streakStats(acts, '2026-11-20').currentStreak).toBe(0)
  })
  test('vueltas totales y tiempo ganado por coche y circuito', () => {
    const acts = [
      act({ id: '1', date: '2026-11-01', lapTimes: [101000, 100000], laps: 2 }),
      act({ id: '2', date: '2026-11-10', lapTimes: [97500], laps: 1 }),
      act({ id: '3', date: '2026-11-11', vehicleId: 'v2', lapTimes: [90000], laps: 1 }), // otro coche: no se compara
    ]
    const s = streakStats(acts, '2026-11-18')
    expect(s.totalLaps).toBe(4)
    expect(s.timeSavedMs).toBe(2500)
  })
  test('sin actividades todo es cero', () => {
    expect(streakStats([], '2026-11-18')).toEqual({ totalLaps: 0, currentStreak: 0, bestStreak: 0, timeSavedMs: 0 })
  })
})

describe('validateActivity con sectores y consumo', () => {
  const base = act({ lapTimes: [100000, 99000], laps: 2 })
  test('acepta sectores alineados con las vueltas (también vacíos) y un consumo válido', () => {
    expect(validateActivity({ ...base, sectors: [[30000, 40000, 30000], []], fuelPerLap: 2.61 })).toEqual([])
  })
  test('rechaza sectores que no cuadran con las vueltas o con tiempos no válidos', () => {
    expect(validateActivity({ ...base, sectors: [[30000]] })).not.toEqual([])
    expect(validateActivity({ ...base, sectors: [[0], []] })).not.toEqual([])
  })
  test('rechaza un consumo imposible', () => {
    expect(validateActivity({ ...base, fuelPerLap: -1 })).not.toEqual([])
    expect(validateActivity({ ...base, fuelPerLap: 500 })).not.toEqual([])
  })
})
