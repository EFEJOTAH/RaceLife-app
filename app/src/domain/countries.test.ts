import { describe, expect, test } from 'vitest'
import { countryCodeFromName, countryForMake, countryName, normalizeCountry } from './countries'

describe('countryForMake', () => {
  test.each([
    ['Toyota', 'JP'],
    ['Ferrari', 'IT'],
    ['Alfa Romeo', 'IT'],
    ['MERCEDES-BENZ', 'DE'],
    ['Citroën', 'FR'],
    ['  seat ', 'ES'],
    ['Aston Martin', 'GB'],
    ['Ford', 'US'],
    ['Alfa', 'IT'],
    ['Toyota Gazoo Racing', 'JP'],
    ['BMW M', 'DE'],
  ])('%s → %s', (make, code) => {
    expect(countryForMake(make)).toBe(code)
  })

  test('una marca desconocida o vacía no tiene país', () => {
    expect(countryForMake('Marca Inventada')).toBeUndefined()
    expect(countryForMake('')).toBeUndefined()
    expect(countryForMake(undefined)).toBeUndefined()
  })
})

describe('normalizeCountry', () => {
  test('dos letras, en mayúsculas', () => {
    expect(normalizeCountry('it')).toBe('IT')
    expect(normalizeCountry(' jp ')).toBe('JP')
  })

  test.each([['ITA'], ['I'], [''], ['1T'], [5], [null], [undefined]])('%j no es un código', (v) => {
    expect(normalizeCountry(v)).toBeUndefined()
  })
})

describe('countryCodeFromName / countryName', () => {
  test.each([['Italia', 'IT'], ['italy', 'IT'], ['Reino Unido', 'GB'], ['Gales', 'GB'], ['Alsacia', 'FR'], ['Francia', 'FR'], ['France', 'FR'], ['Corea del Sur', 'KR'], ['IT', 'IT'], [' alemania ', 'DE']])('%s → %s', (name, code) => {
    expect(countryCodeFromName(name)).toBe(code)
  })

  test('un nombre que no es un país no da código', () => {
    expect(countryCodeFromName('Marte')).toBeUndefined()
    expect(countryCodeFromName('')).toBeUndefined()
    expect(countryCodeFromName(undefined)).toBeUndefined()
  })

  test('countryName escribe el país en español', () => {
    expect(countryName('IT')).toBe('Italia')
    expect(countryName('gb')).toBe('Reino Unido')
    expect(countryName('1')).toBeUndefined()
  })
})
