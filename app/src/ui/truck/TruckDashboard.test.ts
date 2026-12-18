import { expect, test } from 'vitest'
import type { Delivery } from '../../truck/logbook'
import { weekChange } from './TruckDashboard'

const on = (date: string) => ({ date }) as Delivery
const count = (rows: Delivery[]) => rows.length

test('compara los últimos 7 días con los 7 anteriores', () => {
  const list = ['2026-12-16', '2026-12-12', '2026-12-10', '2026-12-09', '2026-12-03'].map(on)
  expect(weekChange(list, '2026-12-16', count)).toBe(50)
})

test('sin semana anterior no hay porcentaje', () => {
  expect(weekChange([on('2026-12-16')], '2026-12-16', count)).toBeUndefined()
})

test('lo anterior a 14 días no cuenta', () => {
  expect(weekChange([on('2026-12-02')], '2026-12-16', count)).toBeUndefined()
})
