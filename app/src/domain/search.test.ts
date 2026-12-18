import { describe, expect, test } from 'vitest'
import { matchesName } from './search'

describe('matchesName', () => {
  test('no distingue mayúsculas ni tildes', () => {
    expect(matchesName('Alsacia Obersteigen', 'ALSACIA')).toBe(true)
    expect(matchesName('Citroën C3', 'citroen')).toBe(true)
    expect(matchesName('Autódromo de Monza', 'autodromo')).toBe(true)
  })

  test('el orden de las palabras da igual, y deben estar todas', () => {
    expect(matchesName('Skoda Fabia RS Rally2', 'rally2 fabia')).toBe(true)
    expect(matchesName('Skoda Fabia RS Rally2', 'fabia seat')).toBe(false)
  })

  test('«rally 2» encuentra «Rally2» y al revés', () => {
    expect(matchesName('Skoda Fabia RS Rally2', 'rally 2')).toBe(true)
    expect(matchesName('Hyundai i20 N Rally 2', 'rally2')).toBe(true)
  })

  test('una búsqueda vacía o de espacios coincide con todo; una que no está, con nada', () => {
    expect(matchesName('Monza', '')).toBe(true)
    expect(matchesName('Monza', '   ')).toBe(true)
    expect(matchesName('Monza', 'imola')).toBe(false)
  })
})
