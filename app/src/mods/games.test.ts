import { describe, expect, test } from 'vitest'
import { GAMES } from './games'

describe('GAMES', () => {
  test('los seis juegos, en orden, con su estado de soporte', () => {
    expect(GAMES.map((g) => g.id)).toEqual(['ac', 'ace', 'acr', 'beamng', 'ets2', 'rbr'])
    expect(Object.fromEntries(GAMES.map((g) => [g.id, g.support]))).toEqual({
      ac: 'full',
      ace: 'cars-only',
      acr: 'liveries-only',
      beamng: 'full',
      ets2: 'full',
      rbr: 'full',
    })
  })

  test.each(GAMES.map((g) => [g.id, g] as const))('%s: guía de 3 a 6 pasos no vacíos y el aviso de seguridad', (_id, g) => {
    expect(g.steps.length).toBeGreaterThanOrEqual(3)
    expect(g.steps.length).toBeLessThanOrEqual(6)
    for (const step of g.steps) expect(step.trim()).not.toBe('')
    expect(g.notices.join(' ')).toContain('instaladores .exe')
  })

  test('Assetto Corsa Rally solo admite pinturas y lo dice', () => {
    const rally = GAMES.find((g) => g.id === 'acr')!
    expect(rally.supportNote).toContain('pinturas')
  })
})
