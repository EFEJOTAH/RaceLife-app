import { expect, test } from 'vitest'
import { autoRef } from './coach'
import type { LapTrace } from '../domain/types'

const lap = (id: string, ms: number, startKmh: number, at: number): LapTrace => ({ id, activityId: '', lap: 1, circuitId: 'c', vehicleId: 'v', ms, date: '2026-12-17', at, profile: { step: 5, length: 10, speed: [startKmh], brake: [0], gas: [1], steer: [0], gear: [4], t: [0], x: [0], z: [0] } })

test('en circuito la vuelta de salida de boxes no vale de referencia', () => {
  expect(autoRef([lap('boxes', 120000, 0, 1)])).toBeUndefined()
  expect(autoRef([lap('boxes', 120000, 0, 1), lap('lanzada', 138000, 210, 2)])?.id).toBe('lanzada')
})
test('autocomparación: la última, aunque no sea la más rápida', () => {
  expect(autoRef([lap('mejor', 130000, 210, 1), lap('ultima', 138000, 210, 2)], new Set(), 'last')?.id).toBe('ultima')
})
test('en un tramo sí se sale parado', () => {
  expect(autoRef([lap('tramo', 300000, 0, 1)], new Set(['c']))?.id).toBe('tramo')
})
