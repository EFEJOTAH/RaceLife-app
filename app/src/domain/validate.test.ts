import { describe, expect, test } from 'vitest'
import {
  sanitizeActivity, sanitizeCircuit, sanitizeVehicle, validateActivity, validateCircuit, validateVehicle,
} from './validate'

const vehicle = {
  id: 'v1',
  make: 'Seat',
  model: 'Ibiza',
  category: 'car',
  type: 'real',
  updatedAt: 1,
}
const activity = {
  id: 'a1',
  vehicleId: 'v1',
  date: '2026-11-17',
  kind: 'road',
  updatedAt: 1,
}
const nextYear = new Date().getFullYear() + 1

describe('validateVehicle', () => {
  test('un vehículo mínimo es válido', () => {
    expect(validateVehicle(vehicle)).toEqual([])
  })
  test('rechaza una marca vacía', () => {
    expect(validateVehicle({ ...vehicle, make: '  ' }).length).toBeGreaterThan(0)
  })
  test('rechaza años fuera de rango', () => {
    expect(validateVehicle({ ...vehicle, year: 1800 }).length).toBeGreaterThan(0)
    expect(validateVehicle({ ...vehicle, year: nextYear + 4 }).length).toBeGreaterThan(0)
  })
  test('acepta años razonables', () => {
    expect(validateVehicle({ ...vehicle, year: 1990 })).toEqual([])
    expect(validateVehicle({ ...vehicle, year: nextYear })).toEqual([])
  })
  test('la categoría es texto libre y opcional: cualquier nombre sirve, o ninguno', () => {
    expect(validateVehicle({ ...vehicle, category: 'Drift de montaña' })).toEqual([])
    const { category: _c, ...sinCategoria } = vehicle
    expect(validateVehicle(sinCategoria)).toEqual([])
  })
  test('rechaza una categoría o subcategoría vacía, que no es texto o demasiado larga', () => {
    for (const bad of ['', '   ', 5, 'x'.repeat(61)]) {
      expect(validateVehicle({ ...vehicle, category: bad }).length, `categoría ${String(bad)}`).toBeGreaterThan(0)
      expect(validateVehicle({ ...vehicle, subcategory: bad }).length, `subcategoría ${String(bad)}`).toBeGreaterThan(0)
    }
  })
  test('acepta subcategoría y simuladores', () => {
    expect(validateVehicle({ ...vehicle, subcategory: 'Touge', simulators: ['Assetto Corsa', 'BeamNG'] })).toEqual([])
  })
  test('rechaza simuladores que no son una lista de textos sensatos', () => {
    expect(validateVehicle({ ...vehicle, simulators: 'Assetto Corsa' }).length).toBeGreaterThan(0)
    expect(validateVehicle({ ...vehicle, simulators: [5] }).length).toBeGreaterThan(0)
    expect(validateVehicle({ ...vehicle, simulators: [''] }).length).toBeGreaterThan(0)
    expect(validateVehicle({ ...vehicle, simulators: ['x'.repeat(61)] }).length).toBeGreaterThan(0)
    expect(validateVehicle({ ...vehicle, simulators: Array.from({ length: 11 }, (_, i) => `S${i}`) }).length).toBeGreaterThan(0)
  })
  test('sanitizeVehicle conserva subcategoría y simuladores', () => {
    const v = sanitizeVehicle({ ...vehicle, subcategory: 'Touge', simulators: ['BeamNG'], evil: 1 } as never)
    expect(v).toMatchObject({ subcategory: 'Touge', simulators: ['BeamNG'] })
    expect('evil' in v).toBe(false)
  })
  test('rechaza una entrada que no es un objeto sin lanzar', () => {
    expect(validateVehicle(null).length).toBeGreaterThan(0)
    expect(validateVehicle('hola').length).toBeGreaterThan(0)
  })
})

describe('pais y credito de foto del vehiculo', () => {
  test('country es un codigo de 2 letras; photoCredit un texto de hasta 200 caracteres', () => {
    expect(validateVehicle({ ...vehicle, country: 'IT', photoCredit: 'Autor · CC BY 4.0 · Wikimedia Commons' })).toEqual([])
    for (const bad of ['ITA', 'i', '', 5, '1T']) expect(validateVehicle({ ...vehicle, country: bad }).length, String(bad)).toBeGreaterThan(0)
    for (const bad of ['', 5, 'x'.repeat(201)]) expect(validateVehicle({ ...vehicle, photoCredit: bad }).length, String(bad)).toBeGreaterThan(0)
  })
  test('sanitizeVehicle los conserva', () => {
    expect(sanitizeVehicle({ ...vehicle, country: 'JP', photoCredit: 'x', evil: 1 } as never)).toMatchObject({ country: 'JP', photoCredit: 'x' })
  })
})

describe('nombre de la tanda', () => {
  test('es texto opcional de 1 a 60 caracteres y la copia de seguridad lo conserva', () => {
    expect(validateActivity({ ...activity, name: 'Tanda de la mañana' })).toEqual([])
    for (const bad of ['', '  ', 5, 'x'.repeat(61)]) expect(validateActivity({ ...activity, name: bad }).length, String(bad)).toBeGreaterThan(0)
    expect(sanitizeActivity({ ...activity, name: 'Jarama 1' } as never)).toMatchObject({ name: 'Jarama 1' })
  })
})

describe('simulador de la actividad', () => {
  test('es texto libre opcional de 1 a 60 caracteres', () => {
    expect(validateActivity({ ...activity, simulator: 'Assetto Corsa' })).toEqual([])
    for (const bad of ['', '  ', 5, 'x'.repeat(61)]) {
      expect(validateActivity({ ...activity, simulator: bad }).length, String(bad)).toBeGreaterThan(0)
    }
  })
  test('sanitizeActivity lo conserva', () => {
    expect(sanitizeActivity({ ...activity, simulator: 'BeamNG', evil: 1 } as never)).toMatchObject({ simulator: 'BeamNG' })
  })
})

describe('campos de texto opcionales', () => {
  test('un vehículo con version, plate, notes o photoId que no son texto es inválido', () => {
    for (const key of ['version', 'plate', 'notes', 'photoId']) {
      expect(validateVehicle({ ...vehicle, [key]: {} }).length, key).toBeGreaterThan(0)
    }
    expect(validateVehicle({ ...vehicle, version: 'GT', plate: 'ABC', notes: 'x', photoId: 'p1' })).toEqual([])
  })
  test('una actividad con notes que no es texto es inválida', () => {
    expect(validateActivity({ ...activity, notes: 42 }).length).toBeGreaterThan(0)
    expect(validateActivity({ ...activity, notes: 'bien' })).toEqual([])
  })
})

describe('sanitize', () => {
  test('sanitizeVehicle conserva solo los campos conocidos', () => {
    expect(sanitizeVehicle({ ...vehicle, plate: 'A', evil: 1 } as never)).toEqual({ ...vehicle, plate: 'A' })
  })
  test('sanitizeActivity conserva solo los campos conocidos', () => {
    expect(sanitizeActivity({ ...activity, laps: 3, evil: { x: 1 } } as never)).toEqual({ ...activity, laps: 3 })
  })
})

describe('validateActivity', () => {
  test('una actividad mínima es válida', () => {
    expect(validateActivity(activity)).toEqual([])
  })
  test('rechaza fechas inválidas o con otro formato', () => {
    expect(validateActivity({ ...activity, date: '2026-13-40' }).length).toBeGreaterThan(0)
    expect(validateActivity({ ...activity, date: '17/11/2026' }).length).toBeGreaterThan(0)
    expect(validateActivity({ ...activity, date: '2026-02-30' }).length).toBeGreaterThan(0)
  })
  test('rechaza distancia o duración negativas', () => {
    expect(validateActivity({ ...activity, distanceKm: -1 }).length).toBeGreaterThan(0)
    expect(validateActivity({ ...activity, durationMin: -5 }).length).toBeGreaterThan(0)
  })
  test('rechaza vueltas no enteras', () => {
    expect(validateActivity({ ...activity, laps: 2.5 }).length).toBeGreaterThan(0)
  })
  test('distancia y duración son opcionales', () => {
    expect(validateActivity({ ...activity, distanceKm: 0, durationMin: 0, laps: 0 })).toEqual([])
  })
  test('rechaza un tipo de actividad desconocido', () => {
    expect(validateActivity({ ...activity, kind: 'flight' }).length).toBeGreaterThan(0)
  })
  test('rechaza una entrada que no es un objeto sin lanzar', () => {
    expect(validateActivity(undefined).length).toBeGreaterThan(0)
  })
})

describe('circuitId y lapTimes en actividades', () => {
  test('un circuitId vacío es inválido y uno con texto es válido', () => {
    expect(validateActivity({ ...activity, circuitId: '' }).length).toBeGreaterThan(0)
    expect(validateActivity({ ...activity, circuitId: 'c1' })).toEqual([])
  })
  test('lapTimes vacío es inválido (se omite si no hay tiempos)', () => {
    expect(validateActivity({ ...activity, lapTimes: [], laps: 0 }).length).toBeGreaterThan(0)
  })
  test('cada tiempo debe ser un entero entre 1 ms y 24 h', () => {
    for (const bad of [[0], [-5], [1.5], [86_400_001], ['81456'], [NaN]]) {
      expect(validateActivity({ ...activity, lapTimes: bad, laps: 1 }).length, JSON.stringify(bad)).toBeGreaterThan(0)
    }
    expect(validateActivity({ ...activity, lapTimes: [1], laps: 1 })).toEqual([])
    expect(validateActivity({ ...activity, lapTimes: [86_400_000], laps: 1 })).toEqual([])
  })
  test('no admite más de 500 tiempos', () => {
    expect(validateActivity({ ...activity, lapTimes: Array(500).fill(60000), laps: 500 })).toEqual([])
    expect(validateActivity({ ...activity, lapTimes: Array(501).fill(60000), laps: 501 }).length).toBeGreaterThan(0)
  })
  test('lapTimes exige laps igual a su longitud', () => {
    expect(validateActivity({ ...activity, lapTimes: [81456, 82000] }).length).toBeGreaterThan(0)
    expect(validateActivity({ ...activity, lapTimes: [81456, 82000], laps: 3 }).length).toBeGreaterThan(0)
    expect(validateActivity({ ...activity, lapTimes: [81456, 82000], laps: 2 })).toEqual([])
  })
  test('lapTimes que no es una lista es inválido', () => {
    expect(validateActivity({ ...activity, lapTimes: 'rápido', laps: 1 }).length).toBeGreaterThan(0)
  })
  test('sanitizeActivity conserva circuitId y lapTimes y descarta lo desconocido', () => {
    const full = { ...activity, circuitId: 'c1', lapTimes: [81456], laps: 1, evil: 1 }
    expect(sanitizeActivity(full as never)).toEqual({ ...activity, circuitId: 'c1', lapTimes: [81456], laps: 1 })
  })
})

const circuit = { id: 'c1', name: 'Monza', kind: 'circuit', updatedAt: 1 }
const trace3 = [[45.6, 9.28], [45.61, 9.29], [45.62, 9.3]]

describe('validateCircuit', () => {
  test('un circuito mínimo es válido', () => {
    expect(validateCircuit(circuit)).toEqual([])
  })
  test('rechaza un nombre vacío, solo espacios o de más de 120 caracteres', () => {
    expect(validateCircuit({ ...circuit, name: '' }).length).toBeGreaterThan(0)
    expect(validateCircuit({ ...circuit, name: '   ' }).length).toBeGreaterThan(0)
    expect(validateCircuit({ ...circuit, name: 'x'.repeat(120) })).toEqual([])
    expect(validateCircuit({ ...circuit, name: 'x'.repeat(121) }).length).toBeGreaterThan(0)
  })
  test('rechaza un tipo desconocido y acepta circuito, tramo y carretera', () => {
    expect(validateCircuit({ ...circuit, kind: 'oval' }).length).toBeGreaterThan(0)
    for (const kind of ['circuit', 'stage', 'road']) expect(validateCircuit({ ...circuit, kind })).toEqual([])
  })
  test('rechaza una longitud negativa o no numérica', () => {
    expect(validateCircuit({ ...circuit, lengthKm: -1 }).length).toBeGreaterThan(0)
    expect(validateCircuit({ ...circuit, lengthKm: NaN }).length).toBeGreaterThan(0)
    expect(validateCircuit({ ...circuit, lengthKm: 5.793 })).toEqual([])
  })
  test('country, sim y notes deben ser texto', () => {
    for (const key of ['country', 'sim', 'notes']) {
      expect(validateCircuit({ ...circuit, [key]: 42 }).length, key).toBeGreaterThan(0)
    }
    expect(validateCircuit({ ...circuit, country: 'Italia', sim: 'AC', notes: 'x' })).toEqual([])
  })
  test('un trace válido de 3 puntos', () => {
    expect(validateCircuit({ ...circuit, trace: trace3, traceSource: 'osm' })).toEqual([])
  })
  test('rechaza un trace con coordenadas fuera de rango, mal formado, corto o demasiado largo', () => {
    const bad = [
      [[91, 0], [0, 0]],
      [[-91, 0], [0, 0]],
      [[0, 181], [0, 0]],
      [[0, 0], [0]],
      [[0, 0], ['a', 'b']],
      [[1, 1]],
      'no es una lista',
      Array(2001).fill([0, 0]),
    ]
    for (const trace of bad) {
      expect(validateCircuit({ ...circuit, trace }).length, JSON.stringify(trace).slice(0, 40)).toBeGreaterThan(0)
    }
    expect(validateCircuit({ ...circuit, trace: Array(2000).fill([0, 0]) })).toEqual([])
  })
  test('traceSource admite osm, ai y manual', () => {
    expect(validateCircuit({ ...circuit, trace: trace3, traceSource: 'ai' })).toEqual([])
    expect(validateCircuit({ ...circuit, trace: trace3, traceSource: 'manual' })).toEqual([])
  })

  test('traceSource solo admite osm y ai', () => {
    expect(validateCircuit({ ...circuit, traceSource: 'google' }).length).toBeGreaterThan(0)
  })
  test('rechaza una entrada que no es un objeto sin lanzar', () => {
    expect(validateCircuit(null).length).toBeGreaterThan(0)
    expect(validateCircuit([1]).length).toBeGreaterThan(0)
  })
  test('sanitizeCircuit conserva los campos conocidos y descarta el resto', () => {
    const full = { ...circuit, country: 'Italia', lengthKm: 5.8, sim: 'AC', notes: 'n', trace: trace3, traceSource: 'osm', evil: 1 }
    const { evil: _evil, ...expected } = full
    expect(sanitizeCircuit(full as never)).toEqual(expected)
  })
})
