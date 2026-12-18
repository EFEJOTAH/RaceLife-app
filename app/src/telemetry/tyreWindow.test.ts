import { expect, test } from 'vitest'
import { heatOf, pressureLevel } from './tyreWindow'

test('clasifica el calor del neumático contra su ventana de trabajo', () => {
  expect(heatOf(50)).toBe('cold')
  expect(heatOf(69.9)).toBe('cold')
  expect(heatOf(70)).toBe('inWindow')
  expect(heatOf(90)).toBe('inWindow')
  expect(heatOf(100)).toBe('inWindow')
  expect(heatOf(110)).toBe('warm')
  expect(heatOf(115)).toBe('hot')
  expect(heatOf(50, { lowC: 30, highC: 40 })).toBe('warm')
  expect(heatOf(60, { lowC: 30, highC: 40 })).toBe('hot')
})
test('clasifica la presión', () => {
  expect(pressureLevel(25)).toBe('low')
  expect(pressureLevel(27)).toBe('inWindow')
  expect(pressureLevel(29)).toBe('high')
})
