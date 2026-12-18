import { expect, test } from 'vitest'
import { classify, createFuel, refuelStops } from './fuel'

const run = (f: ReturnType<typeof createFuel>, litros: number[]) => litros.forEach((l) => { f.frame(l); f.lap() })

test('la primera vuelta no cuenta y luego mide la media de la ventana', () => {
  const f = createFuel()
  run(f, [50, 47, 44, 41])
  const s = f.snapshot()
  expect(s.samples).toBe(3)
  expect(s.perLap).toBeCloseTo(3)
  expect(s.lapsLeft).toBeCloseTo(41 / 3)
  expect(s.status).toBe('plenty')
})
test('una vuelta con repostaje se descarta y no borra lo medido', () => {
  const f = createFuel()
  run(f, [50, 47, 44, 60, 57])
  expect(f.snapshot().samples).toBe(3)
  expect(f.snapshot().perLap).toBeCloseTo(3)
})
test('un consumo raro espera a repetirse', () => {
  const f = createFuel()
  run(f, [60, 57, 54, 51, 44])
  expect(f.snapshot().samples).toBe(3)
  run(f, [37])
  expect(f.snapshot().samples).toBe(5)
})
test('sin consumo se marca y no entra en la media', () => {
  const f = createFuel()
  run(f, [50, 50, 50])
  expect(f.snapshot().noBurn).toBe(true)
  expect(f.snapshot().perLap).toBeUndefined()
})
test('combustible hasta meta, a añadir, paradas y ahorro', () => {
  const f = createFuel()
  run(f, [50, 47, 44, 41])
  const s = f.snapshot({ tank: 50, lapsToFinish: 20 })
  expect(s.toFinish).toBeCloseTo(63)
  expect(s.toAdd).toBeCloseTo(9)
  expect(s.stops).toBe(1)
  expect(s.saveTarget).toBeCloseTo(41 / 21)
  expect(s.saveDelta).toBeGreaterThan(0.3)
})
test('estado y paradas', () => {
  expect(['unknown', 'critical', 'low', 'adequate', 'plenty']).toEqual([classify(), classify(0.9), classify(1.5), classify(4), classify(5)])
  expect(refuelStops(40, 10, 50, 3)).toBeUndefined()
  expect(refuelStops(120, 10, 50, 3)).toBe(3)
})
