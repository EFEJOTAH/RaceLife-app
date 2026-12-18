import { describe, expect, test } from 'vitest'
import { fmtLapTime, parseLapRows, parseLapTime } from './lapTime'

describe('parseLapRows', () => {
  test('convierte las filas válidas e ignora las vacías', () => {
    expect(parseLapRows(['1:21.456', '', '  ', '81,5'])).toEqual({ times: [81456, 81500], errors: [] })
  })
  test('sin filas o con todas vacías no hay tiempos ni errores', () => {
    expect(parseLapRows([])).toEqual({ times: [], errors: [] })
    expect(parseLapRows(['', ' '])).toEqual({ times: [], errors: [] })
  })
  test('una fila no válida da un error con su número de vuelta (contando las vacías)', () => {
    const r = parseLapRows(['1:21.456', 'abc', '', '0'])
    // En iPhone el teclado decimal no tiene «:»; el mensaje debe ofrecer también la forma en segundos.
    expect(r.errors).toEqual([
      'El tiempo de la vuelta 2 no es válido (usa m:ss.mmm o segundos, p. ej. 1:21.456 u 81,456).',
      'El tiempo de la vuelta 4 no es válido (usa m:ss.mmm o segundos, p. ej. 1:21.456 u 81,456).',
    ])
    expect(r.times).toEqual([81456])
  })
})

describe('parseLapTime', () => {
  test.each([
    ['1:21.456', 81456],
    ['81,456', 81456],
    ['81.5', 81500],
    ['0:58.1', 58100],
    ['1:05', 65000],
    ['1:2', 62000],
    ['1:02:03.456', 3723456],
    [' 1:21.456 ', 81456],
    ['1:21,5', 81500],
    ['1:21.05', 81050],
  ])('%s → %i ms', (input, ms) => {
    expect(parseLapTime(input)).toBe(ms)
  })

  test('vacío o solo espacios no es un dato', () => {
    expect(parseLapTime('')).toBeUndefined()
    expect(parseLapTime('   ')).toBeUndefined()
  })

  test.each(['1:75.000', '0', '0:00.000', '-5', 'abc', '1:21.4567', '1::5', '1:21.', '1:2:3:4', '1:60'])(
    '«%s» no es un tiempo válido (NaN, no un tiempo inventado)',
    (input) => {
      expect(Number.isNaN(parseLapTime(input))).toBe(true)
    },
  )
})

describe('fmtLapTime', () => {
  test.each([
    [81456, '1:21.456'],
    [58123, '0:58.123'],
    [3723456, '1:02:03.456'],
    [5, '0:00.005'],
    [60000, '1:00.000'],
  ])('%i ms → %s', (ms, text) => {
    expect(fmtLapTime(ms)).toBe(text)
  })

  test('ida y vuelta con parseLapTime', () => {
    for (const ms of [1, 999, 58123, 81456, 3723456]) expect(parseLapTime(fmtLapTime(ms))).toBe(ms)
  })
})
