import { describe, expect, test } from 'vitest'
import { parseCoordinates } from './coords'

describe('parseCoordinates · un punto', () => {
  test('lo que copia Google Maps con clic derecho: «lat, lon»', () => {
    expect(parseCoordinates('45.6191059, 9.282641')).toEqual([[45.6191059, 9.282641]])
  })

  test.each([
    ['con espacio y sin coma', '45.6191059 9.282641'],
    ['con punto y coma', '45.6191059; 9.282641'],
    ['entre paréntesis', '(45.6191059, 9.282641)'],
    ['entre corchetes', '[45.6191059,9.282641]'],
    ['con espacios de más y salto de línea', '  45.6191059 ,   9.282641 \n'],
  ])('formato %s', (_n, text) => {
    expect(parseCoordinates(text)).toEqual([[45.6191059, 9.282641]])
  })

  test('negativos (hemisferio sur y oeste)', () => {
    expect(parseCoordinates('-33.8688, -151.2093')).toEqual([[-33.8688, -151.2093]])
  })

  test('enteros también valen', () => {
    expect(parseCoordinates('45, 9')).toEqual([[45, 9]])
  })
})

describe('parseCoordinates · enlaces de Google Maps', () => {
  test('con @lat,lon,zoom', () => {
    expect(parseCoordinates('https://www.google.com/maps/place/Monza/@45.6191059,9.282641,15z/data=!3m1')).toEqual([[45.6191059, 9.282641]])
  })

  test('con !3d…!4d… (el punto exacto del lugar, antes que el @ del mapa)', () => {
    expect(
      parseCoordinates('https://www.google.com/maps/place/X/@45.60,9.20,15z/data=!3d45.6191059!4d9.282641'),
    ).toEqual([[45.6191059, 9.282641]])
  })

  test.each(['q', 'll', 'query'])('con ?%s=lat,lon', (key) => {
    expect(parseCoordinates(`https://maps.google.com/?${key}=45.6191059,9.282641`)).toEqual([[45.6191059, 9.282641]])
  })
})

describe('parseCoordinates · grados, minutos y segundos', () => {
  test('45°37\'08.8"N 9°16\'57.5"E', () => {
    const [p] = parseCoordinates('45°37\'08.8"N 9°16\'57.5"E')
    expect(p[0]).toBeCloseTo(45.619111, 5)
    expect(p[1]).toBeCloseTo(9.282639, 5)
  })

  test('sur y oeste dan negativos, y la O española es oeste', () => {
    const [a] = parseCoordinates('33°52\'07.7"S 151°12\'33.5"E')
    expect(a[0]).toBeLessThan(0)
    const [b] = parseCoordinates('40°26\'46"N 3°42\'10"O')
    expect(b[1]).toBeLessThan(0)
    expect(b[1]).toBeCloseTo(-3.702778, 5)
  })

  test('con los símbolos ′ ″ de Google', () => {
    const [p] = parseCoordinates('45°37′08.8″N 9°16′57.5″E')
    expect(p[0]).toBeCloseTo(45.619111, 5)
  })
})

describe('parseCoordinates · varios puntos', () => {
  test('uno por línea', () => {
    expect(parseCoordinates('45.1, 9.1\n45.2, 9.2\n45.3, 9.3')).toEqual([[45.1, 9.1], [45.2, 9.2], [45.3, 9.3]])
  })

  test('separados por punto y coma', () => {
    expect(parseCoordinates('45.1, 9.1; 45.2, 9.2; 45.3, 9.3')).toEqual([[45.1, 9.1], [45.2, 9.2], [45.3, 9.3]])
  })

  test('las líneas que no son coordenadas se saltan', () => {
    expect(parseCoordinates('Salida\n45.1, 9.1\nCurva 1\n45.2, 9.2')).toEqual([[45.1, 9.1], [45.2, 9.2]])
  })

  test('puntos repetidos seguidos se quitan', () => {
    expect(parseCoordinates('45.1, 9.1\n45.1, 9.1\n45.2, 9.2')).toEqual([[45.1, 9.1], [45.2, 9.2]])
  })
})

describe('parseCoordinates · lo que no vale', () => {
  test.each([
    ['vacío', ''],
    ['solo espacios', '   \n  '],
    ['texto sin números', 'Monza, Italia'],
    ['latitud fuera de rango', '95.0, 9.0'],
    ['longitud fuera de rango', '45.0, 190.0'],
    ['un solo número', '45.6191059'],
    ['letras mezcladas', '45.6a, 9.2b'],
  ])('%s → ningún punto', (_n, text) => {
    expect(parseCoordinates(text)).toEqual([])
  })

  test('un punto inválido entre buenos se descarta', () => {
    expect(parseCoordinates('45.1, 9.1\n95, 9\n45.3, 9.3')).toEqual([[45.1, 9.1], [45.3, 9.3]])
  })

  test('no se traga un texto enorme', () => {
    const many = Array.from({ length: 5000 }, (_, i) => `45.${String(i).padStart(4, '0')}, 9.${String(i).padStart(4, '0')}`).join('\n')
    expect(parseCoordinates(many).length).toBeLessThanOrEqual(2000)
  })
})
