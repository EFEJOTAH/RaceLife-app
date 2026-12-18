import { expect, test } from 'vitest'
import type { Delivery } from '../../truck/logbook'
import { cleanRate, lastWeek, streakDays } from './TruckInsights'

const d = (date: string, extra: Partial<Delivery> = {}) =>
  ({ id: date + Math.random(), game: 'ETS2', mode: 'camion', status: 'entregado', category: 'real', date, km: 100, plannedKm: 100, minutes: 60, fines: 0, cargoDamage: 0, ...extra }) as unknown as Delivery

test('la racha cuenta días seguidos y aguanta si hoy aún no has conducido', () => {
  const list = [d('2026-12-17'), d('2026-12-16'), d('2026-12-14')]
  expect(streakDays(list, '2026-12-18')).toBe(2)
  expect(streakDays([d('2026-12-18'), ...list], '2026-12-18')).toBe(3)
  expect(streakDays([], '2026-12-18')).toBe(0)
})

test('la semana va de hace 6 días a hoy y suma los km de cada día', () => {
  const w = lastWeek([d('2026-12-18'), d('2026-12-18'), d('2026-12-12')], '2026-12-18')
  expect(w).toHaveLength(7)
  expect(w[0].day).toBe('2026-12-12')
  expect(w[6].km).toBeGreaterThan(w[0].km)
})

test('entregas limpias: sin multas ni daños en la carga', () => {
  expect(cleanRate([d('2026-12-18'), d('2026-12-17', { fines: 200 }), d('2026-12-16', { cargoDamage: 0.2 }), d('2026-12-15')])).toBe(50)
  expect(cleanRate([])).toBeUndefined()
})
