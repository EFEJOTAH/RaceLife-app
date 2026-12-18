import { describe, expect, test } from 'vitest'
import { fmtDate, fmtDuration, fmtLength, parseNum, splitMinutes, toMinutes } from './format'

describe('fmtLength', () => {
  test('hasta 3 decimales con coma y sin ceros de relleno', () => {
    expect(fmtLength(5.793)).toBe('5,793 km')
    expect(fmtLength(42)).toBe('42 km')
    expect(fmtLength(20.8)).toBe('20,8 km')
  })
  test('sin dato se muestra una raya', () => expect(fmtLength(undefined)).toBe('—'))
})

describe('duraciones fraccionarias', () => {
  test('59,7 min se redondea a 1 h, no a 60 min', () => expect(fmtDuration(59.7)).toBe('1 h'))
  test('119,6 min se redondea a 2 h, no a 1 h 60 min', () => expect(fmtDuration(119.6)).toBe('2 h'))
  test('0,4 min es 0 min', () => expect(fmtDuration(0.4)).toBe('0 min'))
  test('splitMinutes redondea el total antes de repartirlo', () => {
    expect(splitMinutes(119.6)).toEqual({ hours: 2, minutes: 0 })
    expect(splitMinutes(90)).toEqual({ hours: 1, minutes: 30 })
    expect(splitMinutes(59.7)).toEqual({ hours: 1, minutes: 0 })
  })
})

describe('parseNum', () => {
  test('vacío o solo espacios no es un dato', () => {
    expect(parseNum('')).toBeUndefined()
    expect(parseNum('   ')).toBeUndefined()
  })
  test('acepta punto y coma decimal (teclado en español)', () => {
    expect(parseNum('12.5')).toBe(12.5)
    expect(parseNum('12,5')).toBe(12.5)
  })
  test('lo que no es un número da NaN para que la validación lo rechace, no "sin dato"', () => {
    expect(Number.isNaN(parseNum('abc'))).toBe(true)
    expect(Number.isNaN(parseNum('1,2,3'))).toBe(true)
  })
})

describe('fmtDuration', () => {
  test('sin dato se muestra una raya', () => expect(fmtDuration(undefined)).toBe('—'))
  test('horas y minutos', () => expect(fmtDuration(90)).toBe('1 h 30 min'))
  test('solo minutos', () => expect(fmtDuration(45)).toBe('45 min'))
  test('horas exactas', () => expect(fmtDuration(120)).toBe('2 h'))
  test('cero minutos', () => expect(fmtDuration(0)).toBe('0 min'))
})

describe('fmtDate', () => {
  test('pasa de AAAA-MM-DD a DD/MM/AAAA', () => expect(fmtDate('2026-11-17')).toBe('17/11/2026'))
})

describe('toMinutes', () => {
  test('vacío no es un dato', () => expect(toMinutes('', '')).toBeUndefined())
  test('horas y minutos', () => expect(toMinutes('1', '30')).toBe(90))
  test('solo minutos', () => expect(toMinutes('', '45')).toBe(45))
  test('solo horas', () => expect(toMinutes('2', '')).toBe(120))
  test('un texto no numérico da NaN para que la validación lo rechace', () => {
    expect(Number.isNaN(toMinutes('abc', ''))).toBe(true)
  })
})
