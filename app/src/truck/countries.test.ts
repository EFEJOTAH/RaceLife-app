import { expect, test } from 'vitest'
import { countryOf } from './countries'

test('país de una ciudad: acentos, nombres en otros idiomas y desconocidas', () => {
  expect(['München', 'Munich', 'Łódź', 'A Coruña', 'Frankfurt am Main', 'Newcastle-upon-Tyne'].map((c) => countryOf(c, 'ETS2'))).toEqual(['DE', 'DE', 'PL', 'ES', 'DE', 'GB'])
  expect(countryOf('Ciudad de un mod', 'ETS2')).toBe('')
  expect(countryOf('Reno', 'ATS')).toBe('US')
})
