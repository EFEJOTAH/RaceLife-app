import { describe, expect, test } from 'vitest'
import type { Circuit } from '../domain/types'
import { validateCircuit } from '../domain/validate'
import { applyTrace, clearTrace, trackFromPoints } from './apply'
import type { TrackResult } from './types'

const circuit: Circuit = {
  id: 'c1', name: 'Monza', kind: 'circuit', country: 'Italia', sim: 'Assetto Corsa', notes: 'GP', updatedAt: 5,
}
const result: TrackResult = {
  trace: [[45.6, 9.28], [45.61, 9.29], [45.62, 9.3], [45.6, 9.28]],
  closed: true,
  lengthKm: 5.79321,
}

describe('applyTrace con origen ai', () => {
  test('marca el origen ai y NO propone longitud (la de un dibujo de la IA no es fiable)', () => {
    const r = applyTrace(circuit, result, 'ai')
    expect(r.traceSource).toBe('ai')
    expect('lengthKm' in r).toBe(false)
    expect(validateCircuit(r)).toEqual([])
  })

  test('respeta la longitud que ya tuviera el circuito', () => {
    expect(applyTrace({ ...circuit, lengthKm: 5.793 }, result, 'ai').lengthKm).toBe(5.793)
  })
})

describe('applyTrace', () => {
  test('pone el trazado y el origen sin tocar el resto de campos', () => {
    const r = applyTrace(circuit, result)
    expect(r).toMatchObject({
      id: 'c1', name: 'Monza', kind: 'circuit', country: 'Italia', sim: 'Assetto Corsa', notes: 'GP',
      trace: result.trace, traceSource: 'osm',
    })
  })

  test('el resultado es una entrada de repositorio: lleva id pero no updatedAt', () => {
    const r = applyTrace(circuit, result)
    expect(r.id).toBe('c1')
    expect('updatedAt' in r).toBe(false)
  })

  test('sin longitud previa pone la del trazado con 3 decimales', () => {
    expect(applyTrace(circuit, result).lengthKm).toBe(5.793)
  })

  test('una longitud escrita por el usuario NO se pisa', () => {
    expect(applyTrace({ ...circuit, lengthKm: 5.5 }, result).lengthKm).toBe(5.5)
  })

  test('una longitud de 0 escrita por el usuario tampoco se pisa (0 es un dato)', () => {
    expect(applyTrace({ ...circuit, lengthKm: 0 }, result).lengthKm).toBe(0)
  })

  test('sustituye un trazado anterior', () => {
    const old: Circuit = { ...circuit, trace: [[0, 0], [1, 1]], traceSource: 'osm' }
    expect(applyTrace(old, result).trace).toEqual(result.trace)
  })

  test('no modifica el circuito ni el resultado que recibe', () => {
    const c = structuredClone(circuit)
    const r = structuredClone(result)
    applyTrace(c, r)
    expect(c).toEqual(circuit)
    expect(r).toEqual(result)
  })

  test('el resultado pasa la validación de circuitos', () => {
    expect(validateCircuit({ ...applyTrace(circuit, result), updatedAt: 1 })).toEqual([])
  })
})

describe('clearTrace', () => {
  test('quita trace y traceSource y conserva todo lo demás', () => {
    const withMap: Circuit = { ...circuit, lengthKm: 5.793, trace: result.trace, traceSource: 'osm' }
    const r = clearTrace(withMap)
    expect('trace' in r).toBe(false)
    expect('traceSource' in r).toBe(false)
    expect('updatedAt' in r).toBe(false)
    expect(r).toEqual({
      id: 'c1', name: 'Monza', kind: 'circuit', country: 'Italia', sim: 'Assetto Corsa', notes: 'GP', lengthKm: 5.793,
    })
  })

  test('sobre un circuito sin mapa no cambia nada', () => {
    const { updatedAt: _u, ...expected } = circuit
    expect(clearTrace(circuit)).toEqual(expected)
  })
})

describe('applyTrace con origen manual', () => {
  test('marca el origen manual y no propone longitud', () => {
    const r = applyTrace(circuit, result, 'manual')
    expect(r.traceSource).toBe('manual')
    expect('lengthKm' in r).toBe(false)
    expect(validateCircuit(r)).toEqual([])
  })
})

describe('trackFromPoints', () => {
  const ring = (n: number) =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * 2 * Math.PI
      return [Number((45.6 + 0.01 * Math.sin(a)).toFixed(6)), Number((9.28 + 0.014 * Math.cos(a)).toFixed(6))] as [number, number]
    })

  test('con menos de 3 puntos no hay trazado', () => {
    expect(() => trackFromPoints([[45, 9], [45.1, 9.1]])).toThrow('al menos 3')
    expect(() => trackFromPoints([])).toThrow('al menos 3')
  })

  test('un recorrido que vuelve a la meta se cierra', () => {
    const r = trackFromPoints(ring(30))
    expect(r.closed).toBe(true)
    expect(r.trace[0]).toEqual(r.trace[r.trace.length - 1])
    expect(r.lengthKm).toBeGreaterThan(5)
  })

  test('un recorrido abierto (tramo o carretera) no se cierra', () => {
    const line: Array<[number, number]> = Array.from({ length: 10 }, (_, i) => [45 + i * 0.01, 9 + i * 0.005])
    const r = trackFromPoints(line)
    expect(r.closed).toBe(false)
    expect(r.trace).toHaveLength(10)
  })

  test('más de 500 puntos se simplifican a 500 conservando el primero y el último', () => {
    const r = trackFromPoints(ring(900))
    expect(r.trace.length).toBeLessThanOrEqual(500)
    expect(r.trace[0]).toEqual(ring(900)[0])
  })

  test('puntos todos juntos (menos de 150 m) no son un trazado', () => {
    const blob: Array<[number, number]> = Array.from({ length: 5 }, (_, i) => [45 + i * 1e-6, 9])
    expect(() => trackFromPoints(blob)).toThrow('muy juntos')
  })
})
