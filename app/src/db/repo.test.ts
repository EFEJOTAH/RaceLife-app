import { beforeEach, describe, expect, test } from 'vitest'
import { ValidationError } from '../domain/validate'
import { db } from './db'
import {
  deleteActivity, deleteCircuit, deleteLapTime, deleteVehicle, getMeta, getPhoto, listActivities, listCircuits, listVehicles,
  listSessions, reclassifyCircuits, resetAll, saveActivity, saveCircuit, saveSession, saveVehicle, setCircuitImage, setMeta,
} from './repo'

const car = { make: 'Seat', model: 'Ibiza', category: 'car', type: 'real' } as const
const photo = (n = 1) => ({ bytes: new Uint8Array([n, 2, 3]).buffer, mime: 'image/jpeg' })
const tick = () => new Promise((r) => setTimeout(r, 3))

beforeEach(async () => {
  await Promise.all([
    db.vehicles.clear(), db.activities.clear(), db.photos.clear(), db.meta.clear(), db.circuits.clear(), db.sessions.clear(),
  ])
})

describe('vehículos', () => {
  test('guardar asigna id y updatedAt', async () => {
    const v = await saveVehicle(car)
    expect(v.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(v.updatedAt).toBeGreaterThan(0)
    expect(await listVehicles()).toHaveLength(1)
  })

  test('editar mantiene el id y sube updatedAt', async () => {
    const v1 = await saveVehicle(car)
    await tick()
    const v2 = await saveVehicle({ ...car, id: v1.id, model: 'Leon' })
    expect(v2.id).toBe(v1.id)
    expect(v2.updatedAt).toBeGreaterThan(v1.updatedAt)
    expect(await listVehicles()).toHaveLength(1)
    expect((await listVehicles())[0].model).toBe('Leon')
  })

  test('un vehículo inválido lanza ValidationError y no escribe', async () => {
    await expect(saveVehicle({ ...car, make: '' })).rejects.toBeInstanceOf(ValidationError)
    expect(await listVehicles()).toHaveLength(0)
  })

  test('foto: undefined la conserva, null la quita, un valor la sustituye', async () => {
    const v1 = await saveVehicle(car, photo(1))
    expect(v1.photoId).toBeDefined()
    const v2 = await saveVehicle({ ...car, id: v1.id }, undefined)
    expect(v2.photoId).toBe(v1.photoId)
    const v3 = await saveVehicle({ ...car, id: v1.id }, photo(9))
    expect(v3.photoId).not.toBe(v1.photoId)
    expect(await db.photos.count()).toBe(1)
    expect(await getPhoto(v1.photoId!)).toBeUndefined()
    const v4 = await saveVehicle({ ...car, id: v1.id }, null)
    expect(v4.photoId).toBeUndefined()
    expect(await db.photos.count()).toBe(0)
  })

  test('borrar un vehículo borra sus actividades y su foto, y respeta las de otros', async () => {
    const a = await saveVehicle(car, photo())
    const b = await saveVehicle({ ...car, model: 'Leon' })
    const act = { date: '2026-11-17', kind: 'road' } as const
    await saveActivity({ ...act, vehicleId: a.id })
    await saveActivity({ ...act, vehicleId: a.id, distanceKm: 5 })
    const keep = await saveActivity({ ...act, vehicleId: b.id })

    await deleteVehicle(a.id)

    expect((await listVehicles()).map((v) => v.id)).toEqual([b.id])
    expect((await listActivities()).map((x) => x.id)).toEqual([keep.id])
    expect(await getPhoto(a.photoId!)).toBeUndefined()
    expect(await db.photos.count()).toBe(0)
  })
})

describe('actividades', () => {
  test('guardar y borrar una actividad', async () => {
    const v = await saveVehicle(car)
    const a = await saveActivity({ vehicleId: v.id, date: '2026-11-17', kind: 'circuit', laps: 3 })
    expect((await listActivities())[0]).toMatchObject({ id: a.id, laps: 3 })
    await deleteActivity(a.id)
    expect(await listActivities()).toHaveLength(0)
  })

  test('un vehicleId inexistente se rechaza', async () => {
    await expect(
      saveActivity({ vehicleId: 'nope', date: '2026-11-17', kind: 'road' }),
    ).rejects.toThrow()
    expect(await listActivities()).toHaveLength(0)
  })

  test('una actividad inválida lanza ValidationError', async () => {
    const v = await saveVehicle(car)
    await expect(
      saveActivity({ vehicleId: v.id, date: '2026-13-40', kind: 'road' }),
    ).rejects.toBeInstanceOf(ValidationError)
  })
})

const track = { name: 'Monza', kind: 'circuit' } as const

describe('circuitos', () => {
  test('guardar asigna id y updatedAt', async () => {
    const c = await saveCircuit(track)
    expect(c.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(c.updatedAt).toBeGreaterThan(0)
    expect(await listCircuits()).toHaveLength(1)
  })

  test('editar mantiene el id y sube updatedAt', async () => {
    const c1 = await saveCircuit(track)
    await tick()
    const c2 = await saveCircuit({ ...track, id: c1.id, lengthKm: 5.793 })
    expect(c2.id).toBe(c1.id)
    expect(c2.updatedAt).toBeGreaterThan(c1.updatedAt)
    expect(await listCircuits()).toHaveLength(1)
    expect((await listCircuits())[0].lengthKm).toBe(5.793)
  })

  test('un circuito inválido lanza ValidationError y no escribe', async () => {
    await expect(saveCircuit({ ...track, name: '' })).rejects.toBeInstanceOf(ValidationError)
    expect(await listCircuits()).toHaveLength(0)
  })

  test('saveActivity con un circuitId inexistente lanza y no escribe', async () => {
    const v = await saveVehicle(car)
    await expect(
      saveActivity({ vehicleId: v.id, date: '2026-11-17', kind: 'circuit', circuitId: 'nope' }),
    ).rejects.toThrow('El circuito no existe.')
    expect(await listActivities()).toHaveLength(0)
  })

  test('saveActivity guarda circuito y tiempos de vuelta', async () => {
    const v = await saveVehicle(car)
    const c = await saveCircuit(track)
    const a = await saveActivity({
      vehicleId: v.id, date: '2026-11-17', kind: 'circuit', circuitId: c.id, lapTimes: [81456, 82000], laps: 2,
    })
    expect((await listActivities())[0]).toMatchObject({ id: a.id, circuitId: c.id, lapTimes: [81456, 82000], laps: 2 })
  })

  test('borrar un circuito conserva las actividades, les quita circuitId y mantiene sus tiempos', async () => {
    const v = await saveVehicle(car)
    const c1 = await saveCircuit(track)
    const c2 = await saveCircuit({ name: 'Spa', kind: 'circuit' })
    const act = { vehicleId: v.id, date: '2026-11-17', kind: 'circuit' } as const
    const a1 = await saveActivity({ ...act, circuitId: c1.id, lapTimes: [81456, 82000], laps: 2 })
    const a2 = await saveActivity({ ...act, circuitId: c1.id })
    const other = await saveActivity({ ...act, circuitId: c2.id })
    await tick()

    await deleteCircuit(c1.id)

    const all = await listActivities()
    const get = (id: string) => all.find((x) => x.id === id)!
    expect((await listCircuits()).map((c) => c.id)).toEqual([c2.id])
    expect(all).toHaveLength(3)
    expect('circuitId' in get(a1.id)).toBe(false)
    expect(get(a1.id).lapTimes).toEqual([81456, 82000])
    expect(get(a1.id).laps).toBe(2)
    expect(get(a1.id).updatedAt).toBeGreaterThan(a1.updatedAt)
    expect('circuitId' in get(a2.id)).toBe(false)
    expect(get(other.id)).toEqual(other)
  })

  test('borrar un circuito que no existe no falla', async () => {
    await expect(deleteCircuit('nope')).resolves.toBeUndefined()
  })
})

describe('meta', () => {
  test('setMeta/getMeta ida y vuelta', async () => {
    expect(await getMeta('lastBackupAt')).toBeUndefined()
    await setMeta('lastBackupAt', 123)
    expect(await getMeta<number>('lastBackupAt')).toBe(123)
  })
})

describe('resetAll', () => {
  test('borra los datos de la app y conserva solo la clave de Groq', async () => {
    await saveVehicle(car)
    await setMeta('profile', { name: 'Yo' })
    await setMeta('groqKey', 'gsk_x')
    await setMeta('groqModel', 'm')
    await resetAll()
    expect(await listVehicles()).toHaveLength(0)
    expect(await getMeta('profile')).toBeUndefined()
    expect(await getMeta('groqKey')).toBe('gsk_x')
    expect(await getMeta('groqModel')).toBe('m')
  })
})

describe('sesiones de telemetría', () => {
  const session = (n: number) => ({ id: `s${n}`, game: 'Assetto Corsa', startedAt: n * 1000, endedAt: n * 1000 + 60_000, maxKmh: 200, distanceKm: 5, frames: [[0, 100, 50, 0, 0, 3]] })

  test('solo se conservan las dos últimas, la más reciente primero', async () => {
    for (const n of [1, 3, 2, 4]) await saveSession(session(n))
    expect((await listSessions()).map((x) => x.id)).toEqual(['s4', 's3'])
  })

  test('empezar de cero también las borra', async () => {
    await saveSession(session(1))
    await resetAll()
    expect(await listSessions()).toHaveLength(0)
  })
})

describe('circuitos que no se cierran', () => {
  const loop: Array<[number, number]> = [[40, -3], [40.01, -3], [40.01, -2.99], [40.0005, -3.0005]]
  const line: Array<[number, number]> = [[40, -3], [40.01, -3], [40.02, -2.99]]

  test('al guardar, un circuito con el trazado abierto pasa a tramo y uno cerrado sigue siendo circuito', async () => {
    expect((await saveCircuit({ name: 'Abierto', kind: 'circuit', trace: line })).kind).toBe('stage')
    expect((await saveCircuit({ name: 'Cerrado', kind: 'circuit', trace: loop })).kind).toBe('circuit')
    expect((await saveCircuit({ name: 'Sin mapa', kind: 'circuit' })).kind).toBe('circuit')
  })

  test('reclassifyCircuits corrige los ya guardados y dice cuántos', async () => {
    await db.circuits.bulkPut([
      { id: 'a', name: 'Abierto', kind: 'circuit', trace: line, updatedAt: 1 },
      { id: 'b', name: 'Cerrado', kind: 'circuit', trace: loop, updatedAt: 1 },
      { id: 'c', name: 'Carretera', kind: 'road', trace: line, updatedAt: 1 },
    ])
    expect(await reclassifyCircuits()).toBe(1)
    expect((await listCircuits()).map((c) => [c.id, c.kind]).sort()).toEqual([['a', 'stage'], ['b', 'circuit'], ['c', 'road']])
    expect(await reclassifyCircuits()).toBe(0)
  })
})

describe('imagen del circuito', () => {
  const img = (n: number) => ({ bytes: new Uint8Array([n, 2, 3]).buffer, mime: 'image/jpeg' })

  test('subir, cambiar y quitar: la imagen anterior se borra de la tabla de fotos', async () => {
    const c = await saveCircuit({ name: 'Monza', kind: 'circuit' })
    const a = await setCircuitImage(c.id, img(1))
    expect(await getPhoto(a.imageId!)).toBeDefined()
    const b = await setCircuitImage(c.id, img(2))
    expect(b.imageId).not.toBe(a.imageId)
    expect(await getPhoto(a.imageId!)).toBeUndefined()
    expect(await getPhoto(b.imageId!)).toBeDefined()
    const d = await setCircuitImage(c.id, null)
    expect(d.imageId).toBeUndefined()
    expect(await getPhoto(b.imageId!)).toBeUndefined()
  })

  test('editar el circuito no le quita la imagen, y borrar el circuito la borra', async () => {
    const c = await saveCircuit({ name: 'Monza', kind: 'circuit' })
    const { imageId } = await setCircuitImage(c.id, img(1))
    const edited = await saveCircuit({ id: c.id, name: 'Autodromo di Monza', kind: 'circuit' }) // el formulario no lleva la imagen
    expect(edited.imageId).toBe(imageId)
    await deleteCircuit(c.id)
    expect(await getPhoto(imageId!)).toBeUndefined()
  })

  test('un circuito que ya no existe da un error claro', async () => {
    await expect(setCircuitImage('no-existe', img(1))).rejects.toThrow('ya no existe')
  })
})

describe('borrar un tiempo', () => {
  test('quita la vuelta y sus sectores y deja el resto', async () => {
    const v = await saveVehicle(car)
    const c = await saveCircuit({ name: 'Imola', kind: 'circuit', country: 'IT' } as never)
    const a = await saveActivity({ date: '2026-11-17', kind: 'circuit', vehicleId: v.id, circuitId: c.id, laps: 3, lapTimes: [90000, 85000, 88000], sectors: [[1], [2], [3]] } as never)
    expect(await deleteLapTime(c.id, v.id, 85000)).toBe(1)
    const back = (await listActivities()).find((x) => x.id === a.id)!
    expect(back.lapTimes).toEqual([90000, 88000])
    expect(back.sectors).toEqual([[1], [3]])
    expect(await deleteLapTime(c.id, v.id, 12345)).toBe(0)
  })
})
