import { describe, expect, test } from 'vitest'
import { pageCount, pageOf } from './paginate'

const items = Array.from({ length: 25 }, (_, i) => i + 1)

describe('paginate', () => {
  test('diez por página y sin límite de páginas', () => {
    expect(pageCount(0)).toBe(1)
    expect(pageCount(10)).toBe(1)
    expect(pageCount(11)).toBe(2)
    expect(pageCount(1000)).toBe(100)
    expect(pageOf(items, 1)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(pageOf(items, 3)).toEqual([21, 22, 23, 24, 25])
  })
  test('una página fuera de rango se lleva a la más cercana', () => {
    expect(pageOf(items, 99)).toEqual([21, 22, 23, 24, 25])
    expect(pageOf(items, 0)).toEqual(pageOf(items, 1))
    expect(pageOf([], 1)).toEqual([])
  })
})
