import { describe, expect, test } from 'vitest'
import type { LatLon } from '../lib/geo'
import { isClosedTrace, kindFromTrace, stageIfOpen } from './circuitShape'

// 0,001° de latitud son unos 111 m
const loop: LatLon[] = [[40, -3], [40.01, -3], [40.01, -2.99], [40.0005, -3.0005]] // acaba a ~70 m de la salida
const line: LatLon[] = [[40, -3], [40.01, -3], [40.02, -2.99]] // acaba a 2 km

describe('isClosedTrace', () => {
  test('cerrado si acaba a menos de 300 m de la salida', () => {
    expect(isClosedTrace(loop)).toBe(true)
    expect(isClosedTrace(line)).toBe(false)
  })
  test('sin recorrido (menos de dos puntos) no es cerrado', () => {
    expect(isClosedTrace([])).toBe(false)
    expect(isClosedTrace([[40, -3]])).toBe(false)
  })
})

describe('stageIfOpen', () => {
  test('un circuito abierto pasa a tramo; uno cerrado o sin trazado no cambia', () => {
    expect(stageIfOpen('circuit', line)).toBe('stage')
    expect(stageIfOpen('circuit', loop)).toBe('circuit')
    expect(stageIfOpen('circuit', undefined)).toBe('circuit')
  })
  test('un tramo o una carretera nunca cambian', () => {
    expect(stageIfOpen('stage', loop)).toBe('stage')
    expect(stageIfOpen('road', line)).toBe('road')
  })
})

describe('kindFromTrace', () => {
  test('el trazado de la telemetría decide: cerrado circuito, abierto tramo; la carretera se conserva', () => {
    expect(kindFromTrace('stage', loop)).toBe('circuit')
    expect(kindFromTrace('circuit', line)).toBe('stage')
    expect(kindFromTrace('road', line)).toBe('road')
  })
})
