import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, test } from 'vitest'
import { db } from '../db/db'
import { listActivities, listCircuits, listVehicles } from '../db/repo'
import { carFromId, handshakeRequest, isOwnLap, parseAcPacket, subscribeLapsRequest, trackName } from './ac'
import { ensureVehicle, knownStageKm, recordLap } from './record'

/** Texto UTF-16 de 50 caracteres como lo manda AC: fin con 0 y relleno con «%». */
function put(v: DataView, offset: number, s: string) {
  for (let i = 0; i < 50; i++) v.setUint16(offset + i * 2, i < s.length ? s.charCodeAt(i) : i === s.length ? 0 : 0x25, true)
}
function handshakeAnswer(car: string, track: string, config = ''): Uint8Array {
  const v = new DataView(new ArrayBuffer(408))
  put(v, 0, car)
  put(v, 100, 'Piloto')
  put(v, 208, track)
  put(v, 308, config)
  return new Uint8Array(v.buffer)
}
function lapPacket(car: string, lap: number, ms: number): Uint8Array {
  const v = new DataView(new ArrayBuffer(212))
  v.setInt32(4, lap, true)
  put(v, 8, 'Piloto')
  put(v, 108, car)
  v.setInt32(208, ms, true)
  return new Uint8Array(v.buffer)
}

describe('parseAcPacket', () => {
  test('el saludo de AC trae coche, piloto y circuito', () => {
    const p = parseAcPacket(handshakeAnswer('ks_ferrari_488_gt3', 'monza', 'junior'))
    expect(p).toEqual({ type: 'session', session: { car: 'ks_ferrari_488_gt3', driver: 'Piloto', track: 'monza', trackConfig: 'junior' } })
  })
  test('un paquete de vuelta trae el número, el coche y el tiempo en ms', () => {
    expect(parseAcPacket(lapPacket('ks_toyota_ae86', 3, 98765))).toEqual({
      type: 'lap',
      lap: { lap: 3, driver: 'Piloto', car: 'ks_toyota_ae86', ms: 98765 },
    })
  })
  test('lo que no mide 408 ni 212 bytes se ignora, y un tiempo no válido también', () => {
    expect(parseAcPacket(new Uint8Array(10))).toBeUndefined()
    expect(parseAcPacket(lapPacket('x', 1, 0))).toBeUndefined()
  })
  test('las peticiones miden 12 bytes y llevan la operación al final', () => {
    expect(handshakeRequest()).toHaveLength(12)
    expect(new DataView(subscribeLapsRequest().buffer).getInt32(8, true)).toBe(2)
  })
})

describe('nombres', () => {
  test('el id del coche se convierte en marca y modelo', () => {
    expect(carFromId('ks_ferrari_488_gt3')).toEqual({ make: 'Ferrari', model: '488 GT3' })
    expect(carFromId('ks_toyota_ae86')).toEqual({ make: 'Toyota', model: 'AE86' })
    expect(carFromId('bmw_m3_e30')).toEqual({ make: 'BMW', model: 'M3 E30' })
    expect(carFromId('mimodelo')).toEqual({ make: 'Mimodelo', model: 'Mimodelo' })
  })
  test('circuito con y sin configuración', () => {
    expect(trackName('monza', 'junior')).toBe('Monza (Junior)')
    expect(trackName('ks_nordschleife', '')).toBe('Nordschleife')
  })
})

describe('recordLap', () => {
  beforeEach(async () => {
    await Promise.all([db.vehicles.clear(), db.activities.clear(), db.circuits.clear()])
  })
  const session = { car: 'ks_toyota_ae86', driver: 'J', track: 'monza', trackConfig: '' }
  const day = new Date(2026, 10, 18)

  test('crea coche, circuito y actividad solos con la primera vuelta', async () => {
    const a = await recordLap({ lap: 1, ms: 101000, car: 'ks_toyota_ae86', driver: 'J' }, session, day)
    expect(await listVehicles()).toMatchObject([{ make: 'Toyota', model: 'AE86', type: 'virtual', simulators: ['Assetto Corsa'] }])
    expect(await listCircuits()).toMatchObject([{ name: 'Monza', sim: 'Assetto Corsa' }])
    expect(a).toMatchObject({ date: '2026-11-18', kind: 'circuit', lapTimes: [101000], laps: 1, simulator: 'Assetto Corsa' })
  })

  test('las vueltas siguientes se añaden a la misma actividad y no duplican coche ni circuito', async () => {
    await recordLap({ lap: 1, ms: 101000, car: 'ks_toyota_ae86', driver: 'J' }, session, day)
    await recordLap({ lap: 2, ms: 99500, car: 'ks_toyota_ae86', driver: 'J' }, session, day)
    expect(await listVehicles()).toHaveLength(1)
    expect(await listCircuits()).toHaveLength(1)
    const acts = await listActivities()
    expect(acts).toHaveLength(1)
    expect(acts[0]).toMatchObject({ lapTimes: [101000, 99500], laps: 2 })
  })

  test('el coche anunciado varias veces a la vez entra una sola vez al garaje', async () => {
    await Promise.all([ensureVehicle('ks_porsche_911_gt3_rs', 'Assetto Corsa'), ensureVehicle('ks_porsche_911_gt3_rs', 'Assetto Corsa'), recordLap({ lap: 1, ms: 101000, car: 'ks_porsche_911_gt3_rs', driver: 'J' }, session, day)])
    expect(await listVehicles()).toHaveLength(1)
  })

  test('otro día abre otra actividad', async () => {
    await recordLap({ lap: 1, ms: 101000, car: 'ks_toyota_ae86', driver: 'J' }, session, day)
    await recordLap({ lap: 1, ms: 100000, car: 'ks_toyota_ae86', driver: 'J' }, session, new Date(2026, 10, 19))
    expect(await listActivities()).toHaveLength(2)
  })

  test('un circuito o coche guardado con «�» (texto mal codificado) se reconoce y se corrige con el nombre bueno', async () => {
    const rally = { car: 'Citro�n C3', driver: '', track: 'Suecia Yxtj�rnsh�jden Este', trackConfig: '' }
    await recordLap({ lap: 1, ms: 263000, car: rally.car, driver: '' }, rally, day, 'Assetto Corsa Rally')
    const fixed = { ...rally, car: 'Citroën C3', track: 'Suecia Yxtjärnshöjden Este' }
    await recordLap({ lap: 2, ms: 262000, car: fixed.car, driver: '' }, fixed, day, 'Assetto Corsa Rally')
    expect((await listCircuits()).map((c) => c.name)).toEqual(['Suecia Yxtjärnshöjden Este'])
    expect((await listVehicles()).map((v) => `${v.make} ${v.model}`)).toEqual(['Citroën C3'])
    expect((await listActivities())[0].lapTimes).toEqual([263000, 262000])
    // los signos del nombre no cuentan como comodines: solo «�» vale por una letra
    const odd = { car: 'ks_toyota_ae86', driver: '', track: 'Pista (J�rn) 2.0', trackConfig: '' }
    await recordLap({ lap: 1, ms: 90000, car: odd.car, driver: '' }, odd, day, 'Assetto Corsa Rally')
    await recordLap({ lap: 1, ms: 90000, car: odd.car, driver: '' }, { ...odd, track: 'Pista (Jörn) 2x0' }, day, 'Assetto Corsa Rally')
    expect((await listCircuits()).filter((c) => c.name.startsWith('Pista'))).toHaveLength(2)
  })

  test('sin saludo previo guarda la vuelta sin circuito', async () => {
    const a = await recordLap({ lap: 1, ms: 90000, car: 'ks_toyota_ae86', driver: 'J' }, undefined, day)
    expect(a.circuitId).toBeUndefined()
    expect(await listCircuits()).toHaveLength(0)
  })
})

import { createRun } from './run'

describe('createRun', () => {
  const ring = (n: number, laps = 1) =>
    Array.from({ length: n }, (_, i) => ({ dist: (i / n) * 3000 * laps, x: 300 * Math.cos((i / n) * 2 * Math.PI), z: 300 * Math.sin((i / n) * 2 * Math.PI), kmh: 100 + (i % 50) }))

  test('entrega la distancia recorrida y el trazado desde la vuelta anterior', () => {
    const r = createRun()
    ring(100).forEach((s) => r.sample(s))
    const lap = r.lap()!
    expect(lap.distanceM).toBeCloseTo(2970, 0)
    expect(lap.trace.length).toBe(100)
    expect(lap.maxKmh).toBe(149)
    expect(r.lap()?.distanceM).toBe(0) // la vuelta siguiente empieza donde acabó la anterior
  })

  test('si el contador de la sesión vuelve a cero, empieza de nuevo sin restar', () => {
    const r = createRun()
    r.sample({ dist: 5000, x: 0, z: 0, kmh: 50 })
    r.sample({ dist: 10, x: 1, z: 1, kmh: 50 })
    r.sample({ dist: 110, x: 2, z: 2, kmh: 50 })
    expect(r.lap()!.distanceM).toBe(100)
  })

  test('sin muestras o con valores no numéricos no hay vuelta', () => {
    const r = createRun()
    expect(r.lap()).toBeUndefined()
    r.sample({ dist: NaN, x: 0, z: 0, kmh: 0 })
    expect(r.lap()).toBeUndefined()
  })
})

describe('la vuelta cronometrada', () => {
  /** Recta a 36 km/h (10 m/s) con una muestra cada 100 ms entre `from` y `to` ms; antes de `go` el coche está parado. */
  const drive = (r: ReturnType<typeof createRun>, from: number, to: number, go = 0) => {
    for (let t = from; t <= to; t += 100) r.sample({ dist: Math.max(0, t - go) / 100, x: Math.max(0, t - go) / 100, z: 0, kmh: 36, ts: t })
  }

  test('son los últimos milisegundos oficiales: se quita lo rodado antes y la traza acaba en el tiempo del juego', () => {
    const r = createRun()
    drive(r, 0, 150_000) // 90 s de vuelta tras 60 s de más
    const lap = r.lap(90_000)!
    expect(lap.distanceM).toBeCloseTo(1500)
    expect(lap.lapM).toBeCloseTo(900)
    expect(lap.profile!.length).toBe(900)
    expect(lap.profile!.t[180]).toBeCloseTo(90_000, -1)
    expect(lap.cut).toBeUndefined()
  })

  test('una pausa en mitad de la vuelta no cuenta como tiempo', () => {
    const r = createRun()
    for (let i = 0; i <= 900; i++) r.sample({ dist: i, x: i, z: 0, kmh: 36, ts: i * 100 + (i > 450 ? 30_000 : 0) })
    const lap = r.lap(90_000)!
    expect(lap.lapM).toBeCloseTo(900, -1)
    expect(lap.profile!.t[90]).toBeCloseTo(45_000, -3)
  })

  test('si el seguimiento empezó a media vuelta no hay traza', () => {
    const r = createRun()
    drive(r, 0, 40_000)
    const lap = r.lap(90_000)!
    expect(lap.profile).toBeUndefined()
    expect(lap.cut).toBe(true)
    expect(lap.distanceM).toBeCloseTo(400)
  })

  test('un aviso que llega tarde deja para la vuelta siguiente lo posterior a la meta', () => {
    const r = createRun()
    drive(r, 0, 93_000)
    const lap = r.lap(90_000, 90_000)!
    expect(lap.distanceM).toBeCloseTo(900)
    expect(lap.lapM).toBeCloseTo(900)
    expect(r.peekDistanceM()).toBeCloseTo(30)
  })

  test('sin tiempo oficial (Rally) la traza empieza al ponerse en marcha', () => {
    const r = createRun()
    drive(r, 0, 80_000, 30_000)
    expect(r.lap()!.profile!.t.at(-1)).toBeCloseTo(50_000, -3)
  })

  test('con el cronómetro del tramo (Rally) la traza dura lo mismo que el tiempo del juego', () => {
    const r = createRun()
    // 30 s parado en la salida, 50 s de tramo a 10 m/s y, tras la meta, 10 s frenando hasta pararse y 5 s quieto
    for (let t = 0; t <= 95_000; t += 100) {
      const run = Math.min(Math.max(0, t - 30_000), 50_000)
      const after = Math.min(Math.max(0, t - 80_000), 10_000)
      const dist = run / 100 + after / 100 - after * after / 2_000_000
      r.sample({ dist, x: dist, z: 0, kmh: t > 90_000 ? 0 : 36, ts: t, clock: run })
    }
    const lap = r.lap()!
    expect(lap.profile!.t.at(-1)).toBeCloseTo(50_000, -2)
    expect(lap.lapM).toBeCloseTo(500, 0)
    expect(lap.distanceM).toBeGreaterThan(520)
  })

  test('el último sector se completa aunque el aviso de vuelta llegue antes que su muestra', () => {
    const r = createRun()
    const s = (dist: number, sector: number, lastSector: number) => ({ dist, x: dist, z: 0, kmh: 100, sector, lastSector })
    r.sample(s(0, 0, 0))
    r.sample(s(1000, 1, 31_200))
    r.sample(s(2500, 2, 35_100))
    expect(r.lap(96_000)!.sectors).toEqual([31_200, 35_100, 29_700])
    r.sample(s(2600, 0, 29_700)) // llega tarde: no se apunta a la vuelta nueva
    r.sample(s(3600, 1, 30_900))
    r.sample(s(5100, 2, 34_800))
    r.sample(s(6000, 0, 29_500))
    expect(r.lap(95_200)!.sectors).toEqual([30_900, 34_800, 29_500])
  })

  test('sectores acumulados desde la salida se separan; si no cuadran con el tiempo, no se guardan', () => {
    const s = (dist: number, sector: number, lastSector: number) => ({ dist, x: dist, z: 0, kmh: 100, sector, lastSector })
    const lapWith = (a: number, b: number, c: number) => {
      const r = createRun()
      for (const x of [s(0, 0, 0), s(1000, 1, a), s(2500, 2, b), s(4000, 0, c)]) r.sample(x)
      return r.lap(96_000)!.sectors
    }
    expect(lapWith(31_000, 66_000, 96_000)).toEqual([31_000, 35_000, 30_000])
    expect(lapWith(12_000, 13_000, 14_000)).toBeUndefined()
  })
})

describe('vueltas de otros coches en AC', () => {
  const session = { car: 'x', driver: 'Piloto', track: 'monza', trackConfig: '' }
  const lap = { lap: 1, ms: 90_000, car: 'x', driver: 'IA Rossi' }
  test('solo cuenta la del coche 0 o la de tu nombre', () => {
    expect(isOwnLap({ ...lap, driver: 'Piloto' }, session)).toBe(true)
    expect(isOwnLap({ ...lap, driver: 'Piloto', carId: 4 }, session)).toBe(true)
    expect(isOwnLap(lap, session)).toBe(true) // coche 0: el tuyo aunque el nombre no coincida
    expect(isOwnLap({ ...lap, carId: 4 }, session)).toBe(false)
  })
})

describe('tramos abandonados', () => {
  test('abandoned() devuelve lo recorrido antes del reinicio de la sesión', () => {
    const r = createRun()
    r.sample({ dist: 100, x: 0, z: 0, kmh: 50 })
    r.sample({ dist: 900, x: 1, z: 1, kmh: 80 })
    r.sample({ dist: 5, x: 2, z: 2, kmh: 10 }) // reinicio
    const a = r.abandoned()!
    expect(a.distanceM).toBe(800)
    expect(a.maxKmh).toBe(80)
    expect(r.abandoned()?.distanceM).toBe(0) // ya entregado: lo siguiente es lo del nuevo intento
  })
})

describe('recordLap con telemetría', () => {
  beforeEach(async () => {
    await Promise.all([db.vehicles.clear(), db.activities.clear(), db.circuits.clear()])
  })
  const session = { car: 'ks_toyota_ae86', driver: 'J', track: 'monza', trackConfig: '' }
  const trace = Array.from({ length: 80 }, (_, i) => [0.001 * Math.sin(i / 12), 0.001 * Math.cos(i / 12)] as [number, number])
  const run = { distanceM: 5800, trace, maxKmh: 210 }

  test('suma distancia y duración, y el circuito recibe el mapa y su longitud', async () => {
    const a = await recordLap({ lap: 1, ms: 120000, car: 'ks_toyota_ae86', driver: 'J' }, session, new Date(2026, 10, 18), 'Assetto Corsa', run)
    expect(a.distanceKm).toBeCloseTo(5.8, 3)
    expect(a.durationMin).toBeCloseTo(2, 3)
    const [c] = await listCircuits()
    expect(c).toMatchObject({ traceSource: 'telemetry', lengthKm: 5.8 })
    expect(c.trace!.length).toBeGreaterThan(10)
  })

  test('la segunda vuelta acumula y no pisa el mapa', async () => {
    await recordLap({ lap: 1, ms: 120000, car: 'ks_toyota_ae86', driver: 'J' }, session, new Date(2026, 10, 18), 'Assetto Corsa', run)
    const [first] = await listCircuits()
    const a = await recordLap({ lap: 2, ms: 60000, car: 'ks_toyota_ae86', driver: 'J' }, session, new Date(2026, 10, 18), 'Assetto Corsa', { ...run, trace: trace.slice(0, 60) })
    expect(a.distanceKm).toBeCloseTo(11.6, 3)
    expect(a.durationMin).toBeCloseTo(3, 3)
    expect((await listCircuits())[0].trace).toEqual(first.trace)
  })

  test('el circuito mide la vuelta cronometrada, no lo rodado de más, y una vuelta a medias no lo dibuja', async () => {
    await recordLap({ lap: 1, ms: 120000, car: 'ks_toyota_ae86', driver: 'J' }, session, new Date(2026, 10, 18), 'Assetto Corsa', { ...run, cut: true })
    expect((await listCircuits())[0].trace).toBeUndefined()
    const a = await recordLap({ lap: 2, ms: 120000, car: 'ks_toyota_ae86', driver: 'J' }, session, new Date(2026, 10, 18), 'Assetto Corsa', { ...run, distanceM: 11000, lapM: 5790 })
    expect((await listCircuits())[0].lengthKm).toBe(5.79)
    expect(a.distanceKm).toBeCloseTo(16.8, 3)
  })

  test('una vuelta corta (pit, reinicio) no dibuja el mapa', async () => {
    await recordLap({ lap: 1, ms: 20000, car: 'ks_toyota_ae86', driver: 'J' }, session, new Date(2026, 10, 18), 'Assetto Corsa', { ...run, distanceM: 200 })
    expect((await listCircuits())[0].trace).toBeUndefined()
  })
})

describe('recordLap de un tramo abandonado', () => {
  beforeEach(async () => {
    await Promise.all([db.vehicles.clear(), db.activities.clear(), db.circuits.clear()])
  })
  const session = { car: 'Hyundai i20N Rally2', driver: '', track: 'Gales Cwmbiga', trackConfig: '' }
  const mk = (n: number) => Array.from({ length: n }, (_, i) => [0.0001 * i, 0.0002 * Math.sin(i / 7)] as [number, number])
  const day = new Date(2026, 10, 18)
  const car = 'Hyundai i20N Rally2'

  test('suma distancia y duración y dibuja el mapa, pero no añade ningún tiempo', async () => {
    const a = await recordLap({ lap: 0, ms: 90000, car, driver: '' }, session, day, 'Assetto Corsa Rally', { distanceM: 2000, trace: mk(80), maxKmh: 120 }, true)
    expect(a.lapTimes).toBeUndefined()
    expect(a.laps).toBeUndefined()
    expect(a.distanceKm).toBeCloseTo(2, 3)
    expect(a.durationMin).toBeCloseTo(1.5, 3)
    expect((await listCircuits())[0]).toMatchObject({ traceSource: 'telemetry', lengthKm: 2 })
  })

  test('un tramo completo posterior usa la misma actividad y su mapa más largo sustituye al parcial', async () => {
    await recordLap({ lap: 0, ms: 90000, car, driver: '' }, session, day, 'Assetto Corsa Rally', { distanceM: 2000, trace: mk(80), maxKmh: 120 }, true)
    const a = await recordLap({ lap: 1, ms: 300000, car, driver: '' }, session, day, 'Assetto Corsa Rally', { distanceM: 9000, trace: mk(120), maxKmh: 150 })
    expect(await listActivities()).toHaveLength(1)
    expect(a).toMatchObject({ lapTimes: [300000], laps: 1 })
    expect(a.distanceKm).toBeCloseTo(11, 3)
    expect((await listCircuits())[0]).toMatchObject({ lengthKm: 9 })
  })

  test('un parcial más corto no pisa un mapa más largo', async () => {
    await recordLap({ lap: 1, ms: 300000, car, driver: '' }, session, day, 'Assetto Corsa Rally', { distanceM: 9000, trace: mk(120), maxKmh: 150 })
    await recordLap({ lap: 0, ms: 60000, car, driver: '' }, session, day, 'Assetto Corsa Rally', { distanceM: 1000, trace: mk(60), maxKmh: 90 }, true)
    expect((await listCircuits())[0].lengthKm).toBe(9)
  })
})

describe('fin de tramo automático', () => {
  beforeEach(async () => {
    await Promise.all([db.vehicles.clear(), db.activities.clear(), db.circuits.clear()])
  })
  const session = { car: 'Hyundai i20N Rally2', driver: '', track: 'Gales Cwmbiga', trackConfig: '' }
  const mk = (n: number) => Array.from({ length: n }, (_, i) => [0.0001 * i, 0.0002 * Math.sin(i / 7)] as [number, number])
  const day = new Date(2026, 10, 18)
  const end = (ms: number, distanceM: number) =>
    recordLap({ lap: 0, ms, car: 'Hyundai i20N Rally2', driver: '' }, session, day, 'Assetto Corsa Rally', { distanceM, trace: mk(100), maxKmh: 100 }, 'auto')

  test('el primer intento de un tramo nuevo cuenta como abandonado; uno que llega al 95 % ya tiene tiempo', async () => {
    const first = await end(49421, 913)
    expect(first.lapTimes).toBeUndefined()
    const second = await end(49421, 905)
    expect(second.lapTimes).toEqual([49421])
    expect(second.laps).toBe(1)
  })

  test('un intento mucho más corto que el tramo no suma tiempo', async () => {
    await end(49421, 913)
    const short = await end(20000, 400)
    expect(short.lapTimes).toBeUndefined()
    expect(short.distanceKm).toBeCloseTo(1.313, 3)
  })
})

describe('longitud conocida y distancia en curso', () => {
  beforeEach(async () => {
    await Promise.all([db.vehicles.clear(), db.activities.clear(), db.circuits.clear()])
  })
  test('peekDistanceM no consume lo recorrido', () => {
    const r = createRun()
    expect(r.peekDistanceM()).toBe(0)
    r.sample({ dist: 100, x: 0, z: 0, kmh: 50 })
    r.sample({ dist: 600, x: 1, z: 1, kmh: 50 })
    expect(r.peekDistanceM()).toBe(500)
    expect(r.lap()!.distanceM).toBe(500)
  })
  test('knownStageKm devuelve la longitud del circuito de la sesión, o nada si no existe', async () => {
    const session = { car: 'x', driver: '', track: 'Alsacia Obersteigen', trackConfig: '' }
    expect(await knownStageKm(session, 'Assetto Corsa Rally')).toBeUndefined()
    await db.circuits.put({ id: 'c1', name: 'Alsacia Obersteigen', kind: 'stage', sim: 'Assetto Corsa Rally', lengthKm: 4.6, updatedAt: 1 })
    expect(await knownStageKm(session, 'Assetto Corsa Rally')).toBe(4.6)
  })
})

describe('sectores y combustible', () => {
  beforeEach(async () => {
    await Promise.all([db.vehicles.clear(), db.activities.clear(), db.circuits.clear()])
  })

  test('createRun recoge el tiempo de cada sector al cambiar de sector y el combustible gastado en la vuelta', () => {
    const r = createRun()
    const s = (dist: number, sector: number, lastSector: number, fuel: number) => ({ dist, x: dist, z: 0, kmh: 100, sector, lastSector, fuel })
    r.sample(s(0, 0, 0, 50))
    r.sample(s(1000, 1, 31200, 49.1)) // termina S1
    r.sample(s(2500, 2, 35100, 48.3)) // termina S2
    r.sample(s(4000, 0, 29800, 47.4)) // termina S3 y cruza la meta
    const lap = r.lap()!
    expect(lap.sectors).toEqual([31200, 35100, 29800])
    expect(lap.fuelL).toBe(2.6)
  })

  test('sin sectores (Rally: todo a 0) o con un repostaje no se inventa nada', () => {
    const r = createRun()
    r.sample({ dist: 0, x: 0, z: 0, kmh: 50, sector: 0, lastSector: 0, fuel: 0 })
    r.sample({ dist: 900, x: 900, z: 0, kmh: 50, sector: 0, lastSector: 0, fuel: 0 })
    const lap = r.lap()!
    expect(lap.sectors).toBeUndefined()
    expect(lap.fuelL).toBeUndefined()
    const r2 = createRun()
    r2.sample({ dist: 0, x: 0, z: 0, kmh: 50, fuel: 20 })
    r2.sample({ dist: 900, x: 900, z: 0, kmh: 50, fuel: 60 }) // sube: se repostó
    expect(r2.lap()!.fuelL).toBeUndefined()
  })

  const session = { car: 'ks_ferrari_488_gt3', driver: '', track: 'monza', trackConfig: '' }
  const day = new Date(2026, 10, 18)
  const run = (sectors?: number[], fuelL?: number) => ({ distanceM: 5800, trace: [], maxKmh: 250, ...(sectors ? { sectors } : {}), ...(fuelL ? { fuelL } : {}) })

  test('recordLap guarda los sectores alineados con las vueltas y el consumo medio', async () => {
    await recordLap({ lap: 1, ms: 96000, car: 'ks_ferrari_488_gt3', driver: '' }, session, day, 'Assetto Corsa Competizione', run([31000, 35000, 30000], 2.6))
    const a = await recordLap({ lap: 2, ms: 95000, car: 'ks_ferrari_488_gt3', driver: '' }, session, day, 'Assetto Corsa Competizione', run([30500, 34800, 29700], 2.8))
    expect(a.sectors).toEqual([[31000, 35000, 30000], [30500, 34800, 29700]])
    expect(a.fuelPerLap).toBe(2.7)
  })

  test('una vuelta anterior sin sectores deja un hueco vacío para no descuadrar', async () => {
    await recordLap({ lap: 1, ms: 96000, car: 'ks_ferrari_488_gt3', driver: '' }, session, day, 'Assetto Corsa Competizione', run())
    const a = await recordLap({ lap: 2, ms: 95000, car: 'ks_ferrari_488_gt3', driver: '' }, session, day, 'Assetto Corsa Competizione', run([30500, 34800, 29700]))
    expect(a.sectors).toEqual([[], [30500, 34800, 29700]])
    expect(a.lapTimes).toHaveLength(2)
  })

  test('sin sectores ni consumo la actividad no lleva esos campos', async () => {
    const a = await recordLap({ lap: 1, ms: 96000, car: 'ks_ferrari_488_gt3', driver: '' }, session, day, 'Assetto Corsa Competizione', run())
    expect(a.sectors).toBeUndefined()
    expect(a.fuelPerLap).toBeUndefined()
  })
})

import { deleteActivity, deleteCircuit, listLapTraces, saveLapTrace } from '../db/repo'
import type { LapProfile } from '../analysis/profile'

describe('vueltas con datos de conducción', () => {
  beforeEach(async () => {
    await Promise.all([db.vehicles.clear(), db.activities.clear(), db.circuits.clear(), db.laptraces.clear()])
  })
  const profile: LapProfile = { step: 5, length: 600, speed: [100, 100], brake: [0, 0], gas: [1, 1], steer: [0, 0], gear: [3, 3], t: [0, 180], x: [0, 5], z: [0, 0] }
  const trace = (id: string, ms: number, at: number, extra: Partial<{ circuitId: string; vehicleId: string; activityId: string }> = {}) => ({
    id, activityId: 'a1', lap: 1, circuitId: 'c1', vehicleId: 'v1', ms, date: '2026-11-18', at, profile, ...extra,
  })

  test('por coche y circuito se conservan las 3 mejores y la última', async () => {
    for (const [i, ms] of [90000, 91000, 92000, 93000, 94000].entries()) await saveLapTrace(trace(`t${i}`, ms, 1000 + i))
    await saveLapTrace(trace('ultima', 99000, 5000)) // lenta, pero es la última
    const ids = (await listLapTraces('c1')).map((t) => t.id)
    expect(ids).toEqual(['t0', 't1', 't2', 'ultima'])
  })

  test('otro coche o circuito no se mezcla con la poda', async () => {
    await saveLapTrace(trace('a', 90000, 1))
    await saveLapTrace(trace('b', 80000, 2, { vehicleId: 'v2' }))
    await saveLapTrace(trace('c', 70000, 3, { circuitId: 'c2' }))
    expect((await listLapTraces('c1')).map((t) => t.id).sort()).toEqual(['a', 'b'])
    expect((await listLapTraces('c1', 'v1')).map((t) => t.id)).toEqual(['a'])
  })

  test('al borrar la actividad o el circuito se borran sus vueltas', async () => {
    await saveLapTrace(trace('a', 90000, 1))
    await saveLapTrace(trace('b', 91000, 2, { activityId: 'a2' }))
    await deleteActivity('a1')
    expect((await listLapTraces('c1')).map((t) => t.id)).toEqual(['b'])
    await deleteCircuit('c1')
    expect(await listLapTraces('c1')).toEqual([])
  })

  test('recordLap guarda el perfil de la vuelta junto a la actividad, y una vuelta abandonada no', async () => {
    const session = { car: 'ks_ferrari_488_gt3', driver: '', track: 'monza', trackConfig: '' }
    const day = new Date(2026, 10, 18)
    const run = { distanceM: 5800, trace: [], maxKmh: 250, profile }
    const a = await recordLap({ lap: 1, ms: 96000, car: 'ks_ferrari_488_gt3', driver: '' }, session, day, 'Assetto Corsa Competizione', run)
    const circuitId = a.circuitId!
    const saved = await listLapTraces(circuitId)
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({ activityId: a.id, lap: 1, ms: 96000 })
    await recordLap({ lap: 0, ms: 50000, car: 'ks_ferrari_488_gt3', driver: '' }, session, day, 'Assetto Corsa Competizione', run, true)
    expect(await listLapTraces(circuitId)).toHaveLength(1)
  })
})

describe('vueltas que no son vueltas', () => {
  beforeEach(async () => {
    await Promise.all([db.vehicles.clear(), db.activities.clear(), db.circuits.clear(), db.laptraces.clear()])
  })
  const session = { car: 'ks_toyota_ae86', driver: 'J', track: 'imola', trackConfig: '' }
  const day = new Date(2026, 11, 17)
  const run = (closeM: number) => ({ distanceM: 3000, trace: [], maxKmh: 300, driveMs: 60000, closeM })

  test('la vuelta de salida de boxes no acaba donde empezó: suma distancia pero no se anota como vuelta', async () => {
    await recordLap({ lap: 1, ms: 59868, car: 'ks_toyota_ae86', driver: 'J' }, session, day, 'Assetto Corsa EVO', run(1500))
    const a = (await listActivities())[0]
    expect(a.lapTimes ?? []).toEqual([])
    expect(a.distanceKm).toBeCloseTo(3, 1)
    await recordLap({ lap: 2, ms: 88335, car: 'ks_toyota_ae86', driver: 'J' }, session, day, 'Assetto Corsa EVO', run(12))
    expect((await listActivities())[0].lapTimes).toEqual([88335])
  })
  test('una vuelta un 25 % más rápida que tu mejor con ese coche se descarta aunque no se sepa dónde empezó', async () => {
    await recordLap({ lap: 1, ms: 88335, car: 'ks_toyota_ae86', driver: 'J' }, session, day, 'Assetto Corsa EVO')
    await recordLap({ lap: 2, ms: 59868, car: 'ks_toyota_ae86', driver: 'J' }, session, day, 'Assetto Corsa EVO')
    await recordLap({ lap: 3, ms: 86235, car: 'ks_toyota_ae86', driver: 'J' }, session, day, 'Assetto Corsa EVO')
    expect((await listActivities())[0].lapTimes).toEqual([88335, 86235])
  })
})
