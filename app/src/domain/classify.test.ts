import { describe, expect, test } from 'vitest'
import { canonical, CATEGORIES, inferClass, SUBCATEGORIES } from './classify'

describe('inferClass', () => {
  test.each([
    ['Hyundai', 'i20 N Rally2', 'Rally2', 'Rally'],
    ['Skoda', 'Fabia RS Rally2', 'Rally2', 'Rally'],
    ['Skoda', 'Fabia R5', 'Rally2', 'Rally'],
    ['Toyota', 'GR Yaris Rally1', 'Rally1', 'Rally'],
    ['Ford', 'Fiesta Rally4', 'Rally4', 'Rally'],
    ['Lancia', 'Delta Group B', 'Grupo B', 'Rally'],
    ['Porsche', '911 GT3 R', 'GT3', 'GT'],
    ['Audi', 'RS3 LMS TCR', 'TCR', 'Turismos'],
    ['Toyota', 'GR010 Hypercar', 'Hypercar', 'Resistencia'],
  ])('%s %s → %s / %s', (make, model, category, subcategory) => {
    expect(inferClass(make, model)).toEqual({ category, subcategory })
  })

  test('un coche de calle no tiene clase de competición', () => {
    expect(inferClass('Seat', 'Ibiza FR')).toBeUndefined()
    expect(inferClass('Toyota', 'GR Yaris')).toBeUndefined()
    expect(inferClass(undefined)).toBeUndefined()
  })
})

describe('canonical', () => {
  test('escribe el valor como figura en la lista', () => {
    expect(canonical('rally 2', CATEGORIES)).toBe('Rally2')
    expect(canonical('GRUPO b', CATEGORIES)).toBe('Grupo B')
    expect(canonical('coupe', CATEGORIES)).toBe('Coupé')
    expect(canonical('resistencia', SUBCATEGORIES)).toBe('Resistencia')
  })
  test('lo que no está en la lista se deja tal cual', () => {
    expect(canonical('Camión', CATEGORIES)).toBe('Camión')
  })
})
