import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { beforeEach, describe, expect, test } from 'vitest'
import { db } from '../db/db'
import { deleteCircuit, getMeta, saveActivity, saveCircuit, saveVehicle, setCircuitImage } from '../db/repo'
import { BackupError, exportBackup, importBackup, recordBackupDone } from './backup'
import { getProfile, saveProfile } from '../profile/profile'

type Files = Record<string, Uint8Array>
type Json = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

const clearAll = () =>
  Promise.all([
    db.vehicles.clear(), db.activities.clear(), db.photos.clear(), db.meta.clear(), db.circuits.clear(),
  ])

async function seed() {
  const a = await saveVehicle(
    { make: 'Seat', model: 'Ibiza', category: 'car', type: 'real' },
    { bytes: new Uint8Array([1, 2, 3, 4]).buffer, mime: 'image/jpeg' },
  )
  const b = await saveVehicle({ make: 'Ferrari', model: '296 GT3', category: 'GT3 clásico', subcategory: 'Endurance', simulators: ['Assetto Corsa', 'BeamNG'], type: 'virtual' })
  await saveActivity({ vehicleId: a.id, date: '2026-11-17', kind: 'road', distanceKm: 12, durationMin: 30 })
  const c = await saveCircuit({ name: 'Monza', kind: 'circuit', country: 'Italia', lengthKm: 5.793 })
  await saveActivity({
    vehicleId: b.id, date: '2026-11-18', kind: 'circuit', circuitId: c.id, lapTimes: [70000, 71000], laps: 2,
  })
  return { a, b, c }
}

const byId = (x: { id: string }, y: { id: string }) => (x.id < y.id ? -1 : 1)

async function snapshot(): Promise<string> {
  const photos = (await db.photos.toArray()).sort(byId).map((p) => ({
    id: p.id, mime: p.mime, updatedAt: p.updatedAt, bytes: Array.from(new Uint8Array(p.bytes)),
  }))
  return JSON.stringify({
    vehicles: (await db.vehicles.toArray()).sort(byId),
    activities: (await db.activities.toArray()).sort(byId),
    circuits: (await db.circuits.toArray()).sort(byId),
    photos,
  })
}

const unzip = async (blob: Blob): Promise<Files> => unzipSync(new Uint8Array(await blob.arrayBuffer()))
const zip = (files: Files) => new Blob([zipSync(files) as BlobPart])

/** Reescribe una copia: `fn` recibe los ficheros crudos y los JSON ya parseados. */
async function mutate(blob: Blob, fn: (files: Files, manifest: Json, data: Json) => void): Promise<Blob> {
  const files = await unzip(blob)
  const manifest = JSON.parse(strFromU8(files['manifest.json']))
  const data = JSON.parse(strFromU8(files['data.json']))
  fn(files, manifest, data)
  files['manifest.json'] = strToU8(JSON.stringify(manifest))
  files['data.json'] = strToU8(JSON.stringify(data))
  return zip(files)
}

beforeEach(clearAll)

describe('exportBackup', () => {
  test('exportBackup no marca la copia como hecha; eso lo hace recordBackupDone tras la descarga', async () => {
    await seed()
    await exportBackup()
    expect(await getMeta('lastBackupAt')).toBeUndefined()
    await recordBackupDone()
    expect(await getMeta<number>('lastBackupAt')).toBeGreaterThan(0)
  })

  test('el ZIP lleva manifest, datos y la foto', async () => {
    const { a } = await seed()
    const files = await unzip(await exportBackup())
    const manifest = JSON.parse(strFromU8(files['manifest.json']))
    expect(manifest).toMatchObject({
      format: 'petrolapp-backup', version: 2, counts: { vehicles: 2, activities: 2, photos: 1, circuits: 1 },
    })
    expect(files[`photos/${a.photoId}`]).toEqual(new Uint8Array([1, 2, 3, 4]))
  })
})

describe('importBackup', () => {
  test('ida y vuelta: exportar, vaciar e importar en "replace" devuelve lo mismo', async () => {
    await seed()
    const before = await snapshot()
    const blob = await exportBackup()
    await clearAll()
    const res = await importBackup(blob, 'replace')
    expect(res).toEqual({ vehicles: 2, activities: 2, photos: 1, circuits: 1 })
    expect(await snapshot()).toBe(before)
  })

  test('importar dos veces la misma copia en "merge" no duplica nada', async () => {
    await seed()
    const blob = await exportBackup()
    await clearAll()
    expect(await importBackup(blob, 'merge')).toEqual({ vehicles: 2, activities: 2, photos: 1, circuits: 1 })
    const once = await snapshot()
    expect(await importBackup(blob, 'merge')).toEqual({ vehicles: 0, activities: 0, photos: 0, circuits: 0 })
    expect(await snapshot()).toBe(once)
  })

  test('merge conserva el registro local si es más nuevo', async () => {
    const { a } = await seed()
    const blob = await exportBackup()
    await saveVehicle({ ...a, model: 'Leon' })
    await importBackup(blob, 'merge')
    expect((await db.vehicles.get(a.id))?.model).toBe('Leon')
  })

  test('merge actualiza el registro local si el de la copia es más nuevo', async () => {
    const { a } = await seed()
    const blob = await mutate(await exportBackup(), (_f, _m, data) => {
      const v = data.vehicles.find((x: Json) => x.id === a.id)
      v.model = 'Nuevo'
      v.updatedAt += 10_000_000
    })
    const res = await importBackup(blob, 'merge')
    expect(res.vehicles).toBe(1)
    expect((await db.vehicles.get(a.id))?.model).toBe('Nuevo')
  })

  test('merge deja la copia coherente si la foto cambió (sin fotos huérfanas)', async () => {
    const { a } = await seed()
    const oldBlob = await exportBackup()
    await saveVehicle({ ...a }, { bytes: new Uint8Array([9, 9]).buffer, mime: 'image/jpeg' })
    // la copia antigua es más vieja: el vehículo local (con foto nueva) gana y sólo queda su foto
    await importBackup(oldBlob, 'merge')
    expect(await db.photos.count()).toBe(1)
  })
})

describe('importBackup rechaza copias inválidas sin tocar nada', () => {
  const cases: Array<[string, (blob: Blob, a: { photoId?: string }) => Promise<Blob>]> = [
    ['bytes que no son un ZIP', async () => new Blob([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])])],
    ['ZIP sin manifest.json', async () => zip({ 'hola.txt': strToU8('hola') })],
    ['ZIP sin data.json', async (b) => {
      const f = await unzip(b)
      delete f['data.json']
      return zip(f)
    }],
    ['formato distinto', (b) => mutate(b, (_f, m) => { m.format = 'otra-cosa' })],
    ['versión superior', (b) => mutate(b, (_f, m) => { m.version = 3 })],
    ['foto alterada', (b, a) => mutate(b, (f) => { f[`photos/${a.photoId}`][0] ^= 255 })],
    ['foto listada pero ausente', (b, a) => mutate(b, (f) => { delete f[`photos/${a.photoId}`] })],
    ['recuentos que no cuadran', (b) => mutate(b, (_f, m) => { m.counts.vehicles = 99 })],
    ['actividad de un vehículo inexistente', (b) => mutate(b, (_f, _m, d) => { d.activities[0].vehicleId = 'fantasma' })],
    ['registro inválido', (b) => mutate(b, (_f, _m, d) => { d.activities[0].distanceKm = -3 })],
    ['vehículo con foto inexistente', (b) => mutate(b, (_f, _m, d) => { d.vehicles[0].photoId = 'no-existe' })],
    ['vehículo sin id', (b) => mutate(b, (_f, _m, d) => { delete d.vehicles[0].id })],
    ['foto con tipo que no es imagen', (b) => mutate(b, (_f, m) => { m.photos[0].mime = 'text/html' })],
    ['actividad con circuito inexistente', (b) => mutate(b, (_f, _m, d) => {
      d.activities.find((x: Json) => x.circuitId).circuitId = 'fantasma'
    })],
    ['circuito inválido', (b) => mutate(b, (_f, _m, d) => { d.circuits[0].name = '' })],
    ['circuito con trazado inválido', (b) => mutate(b, (_f, _m, d) => { d.circuits[0].trace = [[95, 0], [0, 0]] })],
    ['ids de circuito repetidos', (b) => mutate(b, (_f, m, d) => {
      d.circuits.push({ ...d.circuits[0] })
      m.counts.circuits = 2
    })],
    ['recuento de circuitos que no cuadra', (b) => mutate(b, (_f, m) => { m.counts.circuits = 99 })],
    ['circuitos que no son una lista', (b) => mutate(b, (_f, _m, d) => { d.circuits = 'x' })],
    ['tiempos de vuelta incoherentes con las vueltas', (b) => mutate(b, (_f, _m, d) => {
      d.activities.find((x: Json) => x.lapTimes).laps = 5
    })],
    ['ids de vehículo repetidos', (b) => mutate(b, (_f, m, d) => {
      d.vehicles[1].id = d.vehicles[0].id
      m.counts.vehicles = 2
    })],
  ]

  for (const mode of ['replace', 'merge'] as const) {
    test.each(cases)(`${mode}: %s`, async (_name, build) => {
      const { a } = await seed()
      const good = await exportBackup()
      // un dato local que no está en la copia: cualquier escritura parcial cambiaría la instantánea
      await saveVehicle({ make: 'Extra', model: 'Local', category: 'van', type: 'real' })
      const before = await snapshot()

      const bad = await build(good, a)
      await expect(importBackup(bad, mode)).rejects.toBeInstanceOf(BackupError)
      expect(await snapshot()).toBe(before)
    })
  }

  test('el mensaje del error está en español y no está vacío', async () => {
    await expect(importBackup(new Blob([new Uint8Array([1, 2, 3])]), 'merge')).rejects.toThrow(/copia/i)
  })
})

describe('copia versión 2 con circuitos', () => {
  test('una copia versión 1 (sin circuitos) se sigue importando', async () => {
    await seed()
    const v1 = await mutate(await exportBackup(), (_f, m, d) => {
      m.version = 1
      delete m.counts.circuits
      delete d.circuits
      for (const a of d.activities) {
        delete a.circuitId
        delete a.lapTimes
      }
    })
    await clearAll()
    const res = await importBackup(v1, 'replace')
    expect(res).toEqual({ vehicles: 2, activities: 2, photos: 1, circuits: 0 })
    expect(await db.circuits.count()).toBe(0)
  })

  test('un circuito con trazado de OpenStreetMap sobrevive a exportar e importar', async () => {
    const { c } = await seed()
    const trace: Array<[number, number]> = [[45.6222, 9.2859], [45.6101, 9.2933], [45.6044, 9.2802], [45.6222, 9.2859]]
    await saveCircuit({ ...c, trace, traceSource: 'osm' })
    const before = await snapshot()
    const blob = await exportBackup()
    await clearAll()
    await importBackup(blob, 'replace')
    expect(await snapshot()).toBe(before)
    const back = await db.circuits.get(c.id)
    expect(back?.trace).toEqual(trace)
    expect(back?.traceSource).toBe('osm')
  })

  test('la imagen subida a mano de un circuito viaja en la copia, también al combinar con otro dispositivo', async () => {
    const { c } = await seed()
    const withImage = await setCircuitImage(c.id, { bytes: new Uint8Array([9, 8, 7]).buffer, mime: 'image/jpeg' })
    const blob = await exportBackup()
    // «replace»: ida y vuelta idéntica
    const before = await snapshot()
    await clearAll()
    await importBackup(blob, 'replace')
    expect(await snapshot()).toBe(before)
    // «merge» en un dispositivo vacío: llega el circuito con su imagen
    await clearAll()
    await importBackup(blob, 'merge')
    const back = await db.circuits.get(c.id)
    expect(back?.imageId).toBe(withImage.imageId)
    expect(Array.from(new Uint8Array((await db.photos.get(back!.imageId!))!.bytes))).toEqual([9, 8, 7])
  })

  test('combinar no borra como huérfana la imagen de un circuito', async () => {
    const { c } = await seed()
    const { imageId } = await setCircuitImage(c.id, { bytes: new Uint8Array([1]).buffer, mime: 'image/jpeg' })
    await importBackup(await exportBackup(), 'merge')
    expect(await db.photos.get(imageId!)).toBeDefined()
  })

  test('merge conserva un circuito local más nuevo y actualiza uno más viejo', async () => {
    const { c } = await seed()
    const blob = await exportBackup()
    await saveCircuit({ ...c, name: 'Monza GP' }) // el local queda más nuevo que la copia
    await importBackup(blob, 'merge')
    expect((await db.circuits.get(c.id))?.name).toBe('Monza GP')

    const newer = await mutate(blob, (_f, _m, d) => {
      d.circuits[0].name = 'Desde la copia'
      d.circuits[0].updatedAt += 10_000_000
    })
    const res = await importBackup(newer, 'merge')
    expect(res.circuits).toBe(1)
    expect((await db.circuits.get(c.id))?.name).toBe('Desde la copia')
  })

  test('merge acepta una actividad cuyo circuito solo está en la base local', async () => {
    await seed()
    const blob = await mutate(await exportBackup(), (_f, m, d) => {
      d.circuits = []
      m.counts.circuits = 0
    })
    await expect(importBackup(blob, 'merge')).resolves.toBeDefined()
    expect(await db.circuits.count()).toBe(1)
  })

  test('exportar tras borrar un circuito e importar deja las actividades sin circuito y con sus tiempos', async () => {
    const { c } = await seed()
    await deleteCircuit(c.id)
    const before = await snapshot()
    const blob = await exportBackup()
    await clearAll()
    await importBackup(blob, 'replace')
    expect(await snapshot()).toBe(before)
    const withTimes = (await db.activities.toArray()).filter((a) => a.lapTimes)
    expect(withTimes).toHaveLength(1)
    expect('circuitId' in withTimes[0]).toBe(false)
    expect(await db.circuits.count()).toBe(0)
  })
})

describe('importBackup endurecida', () => {
  test('las claves desconocidas de vehículos y actividades no se importan', async () => {
    await seed()
    const blob = await mutate(await exportBackup(), (_f, _m, d) => {
      d.vehicles[0].evil = 'x'
      d.activities[0].evil = 'y'
    })
    await clearAll()
    await importBackup(blob, 'replace')
    expect(Object.keys((await db.vehicles.toArray())[0])).not.toContain('evil')
    expect(Object.keys((await db.activities.toArray())[0])).not.toContain('evil')
  })

  test('una entrada ajena enorme se ignora sin descomprimirse', async () => {
    await seed()
    const files = await unzip(await exportBackup())
    files['extra.bin'] = new Uint8Array(51 * 1024 * 1024)
    await clearAll()
    const res = await importBackup(zip(files), 'replace')
    expect(res.vehicles).toBe(2)
  })

  test('una foto demasiado grande se rechaza con un mensaje claro y sin tocar la base', async () => {
    const { a } = await seed()
    const files = await unzip(await exportBackup())
    files[`photos/${a.photoId}`] = new Uint8Array(51 * 1024 * 1024)
    const before = await snapshot()
    await expect(importBackup(zip(files), 'replace')).rejects.toThrow(/demasiado grande/)
    expect(await snapshot()).toBe(before)
  })
})

describe('el perfil en la copia', () => {
  const profile = { name: 'Piloto', photo: { mime: 'image/jpeg', bytes: new Uint8Array([9, 8, 7, 6, 5]).buffer as ArrayBuffer } }

  test('ida y vuelta en «replace» devuelve nombre y foto', async () => {
    await seed()
    await saveProfile(profile)
    const blob = await exportBackup()
    await clearAll()
    await importBackup(blob, 'replace')
    const back = await getProfile()
    expect(back.name).toBe('Piloto')
    expect(new Uint8Array(back.photo!.bytes)).toEqual(new Uint8Array([9, 8, 7, 6, 5]))
  })

  test('«merge» rellena el perfil si estaba vacío, pero no pisa el que ya tienes', async () => {
    await seed()
    await saveProfile(profile)
    const blob = await exportBackup()
    await clearAll()
    await importBackup(blob, 'merge')
    expect((await getProfile()).name).toBe('Piloto')

    await saveProfile({ name: 'Otro' })
    await importBackup(blob, 'merge')
    expect((await getProfile()).name).toBe('Otro')
  })

  test('«replace» con una copia sin perfil borra el perfil local', async () => {
    await seed()
    const blob = await exportBackup() // sin perfil
    await saveProfile(profile)
    await importBackup(blob, 'replace')
    expect(await getProfile()).toEqual({})
  })

  test('una copia sin perfil (de una versión anterior) se importa igual', async () => {
    await seed()
    const blob = await exportBackup()
    const files = await unzip(blob)
    expect(JSON.parse(strFromU8(files['data.json']))).not.toHaveProperty('profile')
    await expect(importBackup(blob, 'replace')).resolves.toBeDefined()
  })

  test('un perfil dañado en la copia se rechaza con un mensaje claro', async () => {
    await seed()
    const blob = await mutate(await exportBackup(), (_f, _m, data) => {
      data.profile = { name: 'x'.repeat(200) }
    })
    await expect(importBackup(blob, 'replace')).rejects.toThrow(/La copia de seguridad no es válida/)
  })

  test('el nombre y la foto del perfil no están en el manifiesto ni cambian los recuentos', async () => {
    await seed()
    await saveProfile(profile)
    const files = await unzip(await exportBackup())
    const manifest = JSON.parse(strFromU8(files['manifest.json']))
    expect(manifest.counts).toEqual({ vehicles: 2, activities: 2, photos: 1, circuits: 1 })
    expect(JSON.parse(strFromU8(files['data.json'])).profile.name).toBe('Piloto')
  })
})

describe('la telemetría en la copia', () => {
  const clearTelemetry = () => Promise.all([clearAll(), db.laptraces.clear(), db.sessions.clear()])
  beforeEach(clearTelemetry)

  async function seedTelemetry() {
    const { b, c } = await seed()
    const act = (await db.activities.toArray()).find((a) => a.vehicleId === b.id)!
    const row = { step: 5, length: 10, speed: [1, 2], brake: [0, 0], gas: [1, 1], steer: [0, 0], gear: [2, 2], t: [0, 100], x: [0, 1], z: [0, 1] }
    await db.laptraces.put({ id: 't1', activityId: act.id, lap: 1, circuitId: c.id, vehicleId: b.id, ms: 70000, date: '2026-11-18', at: 1, profile: row })
    await db.sessions.put({ id: 's1', game: 'Richard Burns Rally', car: 'Lancer', startedAt: 1000, endedAt: 60000, maxKmh: 150, distanceKm: 2, frames: [[0, 10, 100, 0, 0, 2]] })
  }

  test('las vueltas y las sesiones llegan a otro aparato', async () => {
    await seedTelemetry()
    const blob = await exportBackup()
    await clearTelemetry()
    await importBackup(blob, 'merge')
    await importBackup(blob, 'merge')
    expect((await db.laptraces.toArray()).map((t) => t.id)).toEqual(['t1'])
    expect((await db.sessions.toArray()).map((s) => s.id)).toEqual(['s1'])
  })

  test('una copia sin telemetría no borra las sesiones, y una fila rota se descarta', async () => {
    await seedTelemetry()
    const blob = await exportBackup()
    const old = await mutate(blob, (files) => { delete files['telemetry.json'] })
    await importBackup(old, 'replace')
    expect(await db.sessions.count()).toBe(1)
    const broken = await mutate(blob, (files) => { files['telemetry.json'] = strToU8(JSON.stringify({ laptraces: [{ id: 'x' }], sessions: [null] })) })
    await clearTelemetry()
    await importBackup(broken, 'merge')
    expect(await db.laptraces.count()).toBe(0)
    expect(await db.sessions.count()).toBe(0)
  })
})
