import { describe, expect, test } from 'vitest'
import { gearLabel } from './gear'

describe('gearLabel', () => {
  test.each([
    ['Assetto Corsa', 0, 'R'], ['Assetto Corsa', 1, 'N'], ['Assetto Corsa', 2, '1'], ['Assetto Corsa', 6, '5'],
    ['Assetto Corsa Competizione', 2, '1'], ['Assetto Corsa Rally', 4, '3'], ['Assetto Corsa EVO', 1, 'N'],
    ['BeamNG.drive', 0, 'R'], ['BeamNG.drive', 3, '2'],
  ])('%s: %i → %s (desplazada una unidad)', (game, raw, label) => {
    expect(gearLabel(game, raw)).toBe(label)
  })

  test.each([
    ['iRacing', -1, 'R'], ['iRacing', 0, 'N'], ['iRacing', 4, '4'],
    ['rFactor 2', 3, '3'], ['RaceRoom', 1, '1'], ['Gran Turismo 7', 5, '5'],
  ])('%s: %i → %s', (game, raw, label) => {
    expect(gearLabel(game, raw)).toBe(label)
  })

  test('sin dato o un valor que no es marcha, un guion', () => {
    expect(gearLabel('iRacing', undefined)).toBe('–')
    expect(gearLabel('RaceRoom', -2)).toBe('–')
    expect(gearLabel('iRacing', Number.NaN)).toBe('–')
  })
})
