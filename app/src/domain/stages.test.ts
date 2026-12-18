import { describe, expect, test } from 'vitest'
import { isRallyCar, stageCount, stageCircuitIds } from './stages'
import type { Activity, Circuit, Vehicle } from './types'

const car = (o: Partial<Vehicle> = {}): Vehicle => ({ id: 'v1', make: 'Seat', model: 'Ibiza', type: 'real', updatedAt: 1, ...o })
const act = (o: Partial<Activity> = {}): Activity => ({ id: 'a', vehicleId: 'v1', date: '2026-01-01', kind: 'circuit', updatedAt: 1, ...o }) as Activity
const circuit = (id: string, kind: Circuit['kind']): Circuit => ({ id, name: id, kind, updatedAt: 1 }) as Circuit

describe('isRallyCar', () => {
  test('por subcategoría, por clase o por el nombre del modelo', () => {
    expect(isRallyCar(car({ subcategory: 'Rally' }))).toBe(true)
    expect(isRallyCar(car({ category: 'Rally2' }))).toBe(true)
    expect(isRallyCar(car({ category: 'Grupo B' }))).toBe(true)
    expect(isRallyCar(car({ make: 'Skoda', model: 'Fabia RS Rally2' }))).toBe(true)
  })
  test('un coche de circuito o de calle no lo es', () => {
    expect(isRallyCar(car())).toBe(false)
    expect(isRallyCar(car({ category: 'GT3', subcategory: 'GT' }))).toBe(false)
  })
})

describe('stageCount', () => {
  const ids = stageCircuitIds([circuit('t1', 'stage'), circuit('c1', 'circuit')])
  test('cada tiempo en un tramo es una etapa completada; en un circuito no cuenta', () => {
    expect(stageCount([act({ circuitId: 't1', lapTimes: [1000, 2000] }), act({ circuitId: 'c1', lapTimes: [1000] })], ids)).toBe(2)
  })
  test('sin tiempos cuenta las puestas a mano, o una si no dice nada', () => {
    expect(stageCount([act({ circuitId: 't1', laps: 3 }), act({ circuitId: 't1' })], ids)).toBe(4)
  })
  test('una actividad sin circuito no cuenta', () => {
    expect(stageCount([act({ lapTimes: [1000] })], ids)).toBe(0)
  })
})
