import { describe, expect, test } from 'vitest'
import { shownPlaces } from './places'
import type { Activity, Circuit } from './types'

const place = (id: string, extra: Partial<Circuit>) => ({ id, name: id, kind: 'circuit', ...extra }) as Circuit
const run = (circuitId: string, date: string) => ({ circuitId, date }) as Activity

const circuits = [
  place('Monza', { lengthKm: 5.8, sim: 'AC' }),
  place('Alsacia', { kind: 'stage', lengthKm: 11, sim: 'RBR' }),
  place('Italia', { kind: 'road' }),
]
const activities = [run('Monza', '2026-01-01'), run('Monza', '2026-02-01'), run('Alsacia', '2026-03-01')]
const names = (q: Parameters<typeof shownPlaces>[2]) => shownPlaces(circuits, activities, q).map((c) => c.name)

describe('shownPlaces', () => {
  test('filtra por tipo, simulador y nombre', () => {
    expect(names({})).toEqual(['Alsacia', 'Italia', 'Monza'])
    expect(names({ kind: 'stage' })).toEqual(['Alsacia'])
    expect(names({ sim: 'AC' })).toEqual(['Monza'])
    expect(names({ text: 'ita' })).toEqual(['Italia'])
    expect(names({ kind: 'road', sim: 'AC' })).toEqual([])
  })
  test('ordena por sesiones, por último día o por longitud, y los sin dato al final', () => {
    expect(names({ sort: 'sessions' })).toEqual(['Monza', 'Alsacia', 'Italia'])
    expect(names({ sort: 'recent' })).toEqual(['Alsacia', 'Monza', 'Italia'])
    expect(names({ sort: 'length' })).toEqual(['Alsacia', 'Monza', 'Italia'])
  })
})
