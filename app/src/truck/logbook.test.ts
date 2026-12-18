import { beforeEach, describe, expect, test } from 'vitest'
import { db } from '../db/db'
import { exportBackup, importBackup } from '../backup/backup'
import { accepted, activity, addFree, driven, addDays, applyEvent, awards, category, search,cities, CSV_FIELDS, infractions, lastMonths, monthDays, realLimit, toCsv, top, totals, track, type Delivery, type Job, type TruckEvent, type TruckSample } from './logbook'
import { isWebhook, overlayLines, streamFiles } from './extras'
import { defaultPrefs, getSettings, listDeliveries, onTruckMessage, saveSettings, truckState } from './store'

const sample = (p: Partial<TruckSample> = {}): TruckSample => ({
  type: 'truck', game: 'ETS2', paused: false, kmh: 80, limit: 80, odo: 1000, fuel: 500, x: 10, z: 0, brand: 'Scania', model: 'S', plate: 'AB 123',
  cargoDamage: 0, truckDamage: 0,
  job: { mode: 'camion', from: 'Madrid', fromCompany: 'A', to: 'Lyon', toCompany: 'B', cargo: 'Vidrio', massKg: 18000, plannedKm: 1200, income: 30000, market: 'cargo_market' },
  ...p,
})
const delivered: TruckEvent = { type: 'truckEvent', game: 'ETS2', kind: 'delivered', mode: 'camion', revenue: 31000, xp: 900, km: 0, cargoDamage: 0.02, autoPark: false, autoLoad: false }

function drive(): Job {
  let job = track(undefined, sample(), 0)!
  job = track(job, sample({ odo: 1001, fuel: 499.6, x: 500, kmh: 92 }), 1000)!
  job = applyEvent(job, { type: 'truckEvent', game: 'ETS2', kind: 'fine', amount: 400, offence: 'x' }, 1500, 'f').job!
  return track(job, sample({ odo: 1002, fuel: 499.2, x: 1000 }), 2000)!
}

describe('libro de ruta', () => {
  test('suma kilómetros, combustible, velocidad y multas, y cierra la entrega', () => {
    const d = applyEvent(drive(), delivered, 3000, 'd1').delivery!
    expect(d).toMatchObject({ status: 'entregado', category: 'real', km: 2, avgKmh: 86, fines: 400, fineCount: 1, income: 31000, truck: 'Scania S', topKmh: 92, to: 'Lyon' })
    expect(d.fuelL).toBeCloseTo(0.8)
    expect(d.route).toHaveLength(3)
  })

  test('al entregar el juego vacía el encargo antes de avisar: no se pierde', () => {
    const job = track(drive(), sample({ job: null }), 2500)
    expect(applyEvent(job, delivered, 3000, 'd').delivery?.cargo).toBe('Vidrio')
  })

  test('un viaje rápido no suma kilómetros y la pausa no suma tiempo', () => {
    let job = track(undefined, sample(), 0)!
    job = track(job, sample({ odo: 1500 }), 1000)!
    job = track(job, sample({ odo: 1501, paused: true }), 2000)!
    expect([job.km, job.activeMs]).toEqual([0, 1000])
  })

  test('categorías por velocidad máxima', () => {
    expect([category('ETS2', 100, ''), category('ETS2', 101, ''), category('ATS', 120, ''), category('ETS2', 181, ''), category('ETS2', 90, 'external_contracts')]).toEqual(['real', 'carrera', 'real', 'invalida', 'wot'])
  })

  test('canceladas e inválidas no suman', () => {
    const ok = applyEvent(drive(), delivered, 3000, 'a').delivery!
    const cancel = applyEvent(drive(), { type: 'truckEvent', game: 'ETS2', kind: 'cancelled', mode: 'camion', penalty: 100 }, 3000, 'b').delivery!
    const list: Delivery[] = [ok, cancel, { ...ok, id: 'c', category: 'invalida' }]
    expect(totals(list)).toMatchObject({ count: 1, cancelled: 1, invalid: 1, euros: 31000, tonnes: 18 })
    expect(totals(list).km).toBeCloseTo(driven(ok), 5)
    expect(top(list, (d) => d.to)).toEqual([{ name: 'Lyon', count: 1, km: driven(ok) }])
    expect(awards(1200, 1).filter((a) => a.done).map((a) => a.label)).toEqual(['1000 km', '1 entrega'])
  })

  test('el CSV usa coma decimal y no deja colar fórmulas', () => {
    const d = { ...applyEvent(drive(), delivered, 3000, 'a').delivery!, note: '=1+1;x' }
    const row = toCsv([d]).split('\r\n')[1]
    expect(row).toContain(';2,0;')
    expect(row.endsWith(`;"'=1+1;x"`)).toBe(true)
  })
})

describe('guardado', () => {
  beforeEach(async () => {
    await db.deliveries.clear()
    await db.meta.clear()
  })

  test('de la muestra al aviso: queda guardada, cumple el encargo y viaja en la copia', async () => {
    await saveSettings(() => ({ orders: [{ id: 'o', from: '', to: 'lyon', cargo: '' }] }))
    await onTruckMessage(sample(), 0)
    await onTruckMessage(sample({ odo: 1001 }), 1000)
    await onTruckMessage(delivered, 2000)
    // el juego aún manda el encargo un instante: no debe volver a abrirse
    await onTruckMessage(sample({ odo: 1001 }), 2200)
    expect(truckState().job).toBeUndefined()
    const [d] = await listDeliveries()
    expect(d).toMatchObject({ to: 'Lyon', km: 1 })
    expect((await getSettings()).orders[0].doneBy).toBe(d.id)

    const copy = await exportBackup()
    await db.deliveries.clear()
    await db.meta.clear()
    await importBackup(copy, 'merge')
    expect((await listDeliveries()).map((x) => x.id)).toEqual([d.id])
    expect((await getSettings()).orders).toHaveLength(1)
  })

  test('sin encargo también mide: una fila por día que se guarda al cerrar el juego', async () => {
    for (let i = 0; i <= 4; i++) await onTruckMessage(sample({ job: null, kmh: 90, odo: 500 + i * 0.1 }), 10_000_000 + i * 1000)
    await onTruckMessage({ type: 'truckStatus', game: null }, 10_005_000)
    const rows = await listDeliveries()
    expect(rows).toHaveLength(1)
    expect(rows[0].free).toBe(true)
    expect(driven(rows[0])).toBeCloseTo(0.4, 3)
  })
})

describe('como en TrucksBook', () => {
  test('límite «real» según juego y modo, y distancia aceptada recortada', () => {
    expect([realLimit('ETS2'), realLimit('ETS2', 'bus'), realLimit('ATS'), realLimit('ATS', 'coche')]).toEqual([100, 110, 130, 140])
    expect([accepted({ km: 2000, plannedKm: 1000 }), accepted({ km: 9000, plannedKm: 6000 }), accepted({ km: 50, plannedKm: 0 })]).toEqual([1250, 7000, 50])
  })

  test('un exceso cuenta una vez y la multa queda marcada en la ruta', () => {
    let job = drive() // a 92 con límite de 80
    job = track(job, sample({ odo: 1002, kmh: 95 }), 2100)!
    job = track(job, sample({ odo: 1002, kmh: 70 }), 2200)!
    job = track(job, sample({ odo: 1002, kmh: 90 }), 2300)!
    const d = applyEvent(job, delivered, 3000, 'x').delivery!
    expect(d.speeding).toBe(3)
    expect(d.events).toEqual([[500, 0, 'fine']])
    expect(infractions(d).join()).toContain('3 veces')
  })

  test('gráficas, ciudades y columnas del CSV a elegir', () => {
    const d = applyEvent(drive(), delivered, 3000, 'a').delivery!
    const month = d.date.slice(0, 7)
    expect(lastMonths([d], month).map((m) => m.count)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1])
    expect(monthDays([d], month).filter((x) => x.count)).toHaveLength(1)
    expect(cities([d], 'ETS2').map((c) => c.name)).toEqual(['Madrid', 'Lyon'])
    const skip = CSV_FIELDS.map(([h]) => h).filter((h) => h !== 'Origen' && h !== 'Distancia (km)')
    expect(toCsv([d], ',', skip)).toBe('﻿Origen,Distancia (km)\r\nMadrid,2.0')
  })

  test('buscador de entregas, resumen por días y registro de actividad', () => {
    const d = { ...applyEvent(drive(), delivered, 3000, 'a').delivery!, date: '2026-03-01' }
    const long: Delivery = { ...d, id: 'b', date: '2026-03-02', endedAt: 4000, km: 1200, plannedKm: 1200, avgKmh: 0, to: 'Düsseldorf', game: 'ATS' }
    const list = [d, long]
    expect(search(list, { text: 'dusseldorf vidrio' }).map((x) => x.id)).toEqual(['b'])
    expect(search(list, { since: '2026-03-02', until: '2026-03-02' }).map((x) => x.id)).toEqual(['b'])
    expect(search(list, { game: 'ETS2', status: 'entregado' }).map((x) => x.id)).toEqual(['a'])
    expect([addDays('2026-03-01', -1), addDays('2026-12-31', 1)]).toEqual(['2026-02-28', '2027-01-01'])

    expect(activity(list, [{ at: 3500, text: 'hola' }]).map((e) => e.title)).toEqual([
      'Entrega: Madrid → Düsseldorf', 'Premio conseguido: 1000 km', 'Publicaste en el muro', 'Entrega: Madrid → Lyon', 'Premio conseguido: 1 entrega',
    ])
  })

  test('cartel y textos para directos, y solo webhooks de Discord', () => {
    const s = sample({ kmh: 80 })
    const prefs = { ...defaultPrefs(), units: { distance: 'mi', mass: 'lb', volume: 'gal' } as const }
    expect(overlayLines(s, drive(), undefined, prefs)[0]).toBe('50 mph · límite 50')
    expect(streamFiles(s, drive(), prefs)).toMatchObject({ speed: '50 mph', from: 'Madrid', to: 'Lyon' })
    expect(streamFiles(sample({ job: null }), drive(), prefs).from).toBe('')
    expect(isWebhook('https://discord.com/api/webhooks/123/ab-C_d')).toBe(true)
    for (const url of ['http://discord.com/api/webhooks/1/a', 'https://discord.com.evil.es/api/webhooks/1/a', 'https://example.com/api/webhooks/1/a']) expect(isWebhook(url)).toBe(false)
  })

  test('el muro y los convoyes viajan en la copia; una imagen de fuera no entra', async () => {
    await db.meta.clear()
    const convoy = { id: 'c', at: '2026-12-20T21:00', game: 'ETS2' as const, server: 'Oficial', name: 'Ruta', from: '', to: '', about: '', people: '' }
    await saveSettings(() => ({ posts: [{ id: 'p', at: 1, text: 'hola', image: 'data:image/jpeg;base64,AA==' }], convoys: [convoy] }))
    const good = await exportBackup()
    await db.meta.clear()
    await importBackup(good, 'merge')
    expect((await getSettings()).convoys).toEqual([convoy])

    await saveSettings(() => ({ posts: [{ id: 'p', at: 1, text: 'x', image: 'https://example.com/a.png' }] }))
    const bad = await exportBackup()
    await db.meta.clear()
    await importBackup(bad, 'merge')
    expect((await getSettings()).posts).toEqual([])
  })
})

test('los km son los que cuenta el juego (su cuentakilómetros); sin ellos, la distancia aceptada', () => {
  expect(driven({ km: 900, plannedKm: 300, avgKmh: 80, minutes: 90 })).toBe(900)
  expect(driven({ km: 0, plannedKm: 1000, minutes: 60 })).toBe(0)
  expect(driven({ km: 2000, plannedKm: 1000, minutes: 60 })).toBe(2000)
})

test('la conducción sin encargo suma km al día pero no cuenta como entrega', () => {
  const s = { type: 'truck', game: 'ETS2', paused: false, kmh: 90, limit: 0, odo: 10, fuel: 100, x: 0, z: 0, brand: 'Scania', model: 'S', plate: 'B', cargoDamage: 0, truckDamage: 0, job: null } as TruckSample
  const day = addFree(addFree(undefined, s, 1000 * 60 * 20, 30, 5000), { ...s, kmh: 60 }, 1000 * 60 * 20, 20, 6000)
  expect(day.free).toBe(true)
  expect(driven(day)).toBeCloseTo(50, 5)
  expect(totals([day])).toMatchObject({ count: 0 })
  expect(totals([day]).km).toBeCloseTo(50, 5)
})
