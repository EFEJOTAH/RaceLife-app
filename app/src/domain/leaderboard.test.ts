import { describe, expect, test } from 'vitest'
import { fmtGap, leaderboards } from './leaderboard'
import type { Activity, Circuit, Vehicle } from './types'

let n = 0
const veh = (o: Partial<Vehicle> = {}): Vehicle => ({ id: `v${++n}`, make: 'Ferrari', model: '296', type: 'virtual', updatedAt: 1, ...o })
const act = (o: Partial<Activity> = {}): Activity => ({
  id: `a${++n}`, vehicleId: 'v1', date: '2026-11-01', kind: 'circuit', circuitId: 'c1', updatedAt: 1, ...o,
})
const circuit: Circuit = { id: 'c1', name: 'Monza', kind: 'circuit', sim: 'Assetto Corsa', updatedAt: 1 }

describe('leaderboards', () => {
  const a = veh({ id: 'a' })
  const b = veh({ id: 'b', make: 'Porsche', model: '911' })
  const real = veh({ id: 'r', type: 'real', make: 'Seat', model: 'Ibiza' })

  test('un tablero por simulador, con el mejor tiempo de cada vehículo y la diferencia con el primero', () => {
    const acts = [
      act({ vehicleId: 'a', simulator: 'Assetto Corsa', lapTimes: [91000, 90000], date: '2026-11-02' }),
      act({ vehicleId: 'b', simulator: 'Assetto Corsa', lapTimes: [90500] }),
      act({ vehicleId: 'a', simulator: 'BeamNG', lapTimes: [100000] }),
    ]
    const boards = leaderboards(circuit, acts, [a, b])
    expect(boards.map((x) => x.label)).toEqual(['Assetto Corsa', 'BeamNG'])
    const ac = boards[0].entries
    expect(ac.map((e) => [e.pos, e.vehicleId, e.bestMs, e.gapMs])).toEqual([
      [1, 'a', 90000, 0],
      [2, 'b', 90500, 500],
    ])
    expect(ac[0]).toMatchObject({ date: '2026-11-02', laps: 2 })
    expect(boards[1].entries).toHaveLength(1)
  })

  test('sin simulador en la actividad se usa el del circuito, y si tampoco hay, «Sin simulador»', () => {
    const acts = [act({ vehicleId: 'a', lapTimes: [90000] })]
    expect(leaderboards(circuit, acts, [a])[0].label).toBe('Assetto Corsa')
    expect(leaderboards({ ...circuit, sim: undefined }, acts, [a])[0].label).toBe('Sin simulador')
  })

  test('«Assetto Corsa» y «assetto corsa» son el mismo simulador', () => {
    const acts = [
      act({ vehicleId: 'a', simulator: 'Assetto Corsa', lapTimes: [90000] }),
      act({ vehicleId: 'b', simulator: 'assetto corsa', lapTimes: [91000] }),
    ]
    const boards = leaderboards(circuit, acts, [a, b])
    expect(boards).toHaveLength(1)
    expect(boards[0].entries).toHaveLength(2)
  })

  test('los vehículos reales van en su propio tablero «Real», primero, y nunca mezclados con simuladores', () => {
    const acts = [act({ vehicleId: 'r', lapTimes: [95000] }), act({ vehicleId: 'a', lapTimes: [90000] })]
    const boards = leaderboards(circuit, acts, [a, real])
    expect(boards.map((x) => [x.label, x.type])).toEqual([['Real', 'real'], ['Assetto Corsa', 'virtual']])
    expect(boards[0].entries.map((e) => e.vehicleId)).toEqual(['r'])
  })

  test('solo cuentan actividades de ese circuito con tiempos y de vehículos que existen', () => {
    const acts = [
      act({ vehicleId: 'a', circuitId: 'otro', lapTimes: [1000] }),
      act({ vehicleId: 'a' }),
      act({ vehicleId: 'borrado', lapTimes: [1000] }),
    ]
    expect(leaderboards(circuit, acts, [a])).toEqual([])
  })

  test('empate: gana quien lo hizo antes; y se limita a los N primeros', () => {
    const acts = [
      act({ vehicleId: 'b', simulator: 'X', lapTimes: [90000], date: '2026-11-05' }),
      act({ vehicleId: 'a', simulator: 'X', lapTimes: [90000], date: '2026-11-01' }),
    ]
    expect(leaderboards(circuit, acts, [a, b])[0].entries.map((e) => e.vehicleId)).toEqual(['a', 'b'])
    expect(leaderboards(circuit, acts, [a, b], 1)[0].entries).toHaveLength(1)
  })
})

describe('fmtGap', () => {
  test('la diferencia con el primero, con signo y milésimas', () => {
    expect(fmtGap(0)).toBe('—')
    expect(fmtGap(532)).toBe('+0.532')
    expect(fmtGap(61234)).toBe('+1:01.234')
  })
})
