import { describe, expect, test } from 'vitest'
import type { Circuit, Vehicle } from './types'
import {
  categoryKey, categoryLabel, distinctCategories, distinctSimulators, distinctSubcategories, normalizeSimulators, vehicleMatches,
} from './taxonomy'

const v = (o: Partial<Vehicle> = {}): Vehicle => ({
  id: 'v1', make: 'Seat', model: 'Ibiza', type: 'real', updatedAt: 1, ...o,
})

describe('categoryLabel / categoryKey', () => {
  test('las categorías antiguas se enseñan con su nombre en español', () => {
    expect(categoryLabel('car')).toBe('Coche')
    expect(categoryLabel('gt3')).toBe('GT3')
  })

  test('el texto escrito a mano se enseña tal cual (recortado) y sin categoría es vacío', () => {
    expect(categoryLabel('  Drift  ')).toBe('Drift')
    expect(categoryLabel(undefined)).toBe('')
    expect(categoryLabel('   ')).toBe('')
  })

  test('«car» y «Coche» son la misma categoría; «coche» también (sin importar mayúsculas ni tildes)', () => {
    expect(categoryKey('car')).toBe(categoryKey('Coche'))
    expect(categoryKey('Camión')).toBe(categoryKey('camion'))
    expect(categoryKey('Drift')).not.toBe(categoryKey('Rally'))
  })
})

describe('distinctCategories / distinctSubcategories', () => {
  const list = [
    v({ id: '1', category: 'car', subcategory: 'Utilitario' }),
    v({ id: '2', category: 'Coche', subcategory: 'utilitario' }),
    v({ id: '3', category: 'Drift', subcategory: 'Gymkhana' }),
    v({ id: '4', category: 'drift', subcategory: 'Touge' }),
    v({ id: '5' }),
  ]

  test('categorías usadas, sin repetir y ordenadas', () => {
    expect(distinctCategories(list)).toEqual(['Coche', 'Drift'])
  })

  test('subcategorías usadas dentro de una categoría, sin repetir', () => {
    expect(distinctSubcategories(list, 'Drift')).toEqual(['Gymkhana', 'Touge'])
    expect(distinctSubcategories(list, 'car')).toEqual(['Utilitario'])
  })

  test('sin categoría elegida, todas las subcategorías', () => {
    expect(distinctSubcategories(list, undefined)).toEqual(['Gymkhana', 'Touge', 'Utilitario'])
  })

  test('sin vehículos no hay nada', () => {
    expect(distinctCategories([])).toEqual([])
  })
})

describe('simuladores', () => {
  test('normalizeSimulators recorta, quita vacíos y repetidos y limita a 10', () => {
    expect(normalizeSimulators([' Assetto Corsa ', 'assetto corsa', '', '  ', 'BeamNG'])).toEqual(['Assetto Corsa', 'BeamNG'])
    expect(normalizeSimulators(Array.from({ length: 15 }, (_, i) => `Sim ${i}`))).toHaveLength(10)
  })

  test('distinctSimulators junta los de los vehículos y los de los circuitos', () => {
    const circuits: Circuit[] = [{ id: 'c', name: 'Monza', kind: 'circuit', sim: 'rFactor 2', updatedAt: 1 }]
    const vehicles = [v({ simulators: ['Assetto Corsa', 'BeamNG'] }), v({ id: '2', simulators: ['beamng'] })]
    expect(distinctSimulators(vehicles, circuits)).toEqual(['Assetto Corsa', 'BeamNG', 'rFactor 2'])
  })
})

describe('vehicleMatches', () => {
  const car = v({ category: 'car', simulators: ['Assetto Corsa'] })

  test('sin filtros siempre', () => {
    expect(vehicleMatches(car, {})).toBe(true)
  })

  test('por categoría, también con el nombre antiguo', () => {
    expect(vehicleMatches(car, { category: 'Coche' })).toBe(true)
    expect(vehicleMatches(car, { category: 'Drift' })).toBe(false)
  })

  test('por simulador, sin importar mayúsculas', () => {
    expect(vehicleMatches(car, { simulator: 'assetto corsa' })).toBe(true)
    expect(vehicleMatches(car, { simulator: 'BeamNG' })).toBe(false)
    expect(vehicleMatches(v(), { simulator: 'BeamNG' })).toBe(false)
  })

  test('por subcategoría', () => {
    expect(vehicleMatches(v({ subcategory: 'Touge' }), { subcategory: 'touge' })).toBe(true)
    expect(vehicleMatches(v(), { subcategory: 'touge' })).toBe(false)
  })

  test('los filtros se combinan', () => {
    expect(vehicleMatches(car, { category: 'car', simulator: 'BeamNG' })).toBe(false)
  })
})
