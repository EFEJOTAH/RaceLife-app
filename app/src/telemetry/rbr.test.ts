import 'fake-indexeddb/auto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test, vi } from 'vitest'
import { listActivities, listCircuits, listVehicles } from '../db/repo'
import { getTelemetryStatus, startTelemetry } from './bridge'
import { gearLabel } from './gear'
import { parseRbr, RBR_SIM } from './rbr'

/** Un paquete NGP de 664 bytes con los campos que usa la app, en las posiciones de la cabecera del plugin. */
function packet(p: { steps: number; stage?: number; raceTime: number; toEnd: number; x: number; kmh?: number; slot?: number }) {
  const b = new Uint8Array(664)
  const v = new DataView(b.buffer)
  v.setUint32(0, p.steps, true)
  v.setInt32(4, p.stage ?? 539, true)
  v.setFloat32(12, p.raceTime, true)
  v.setFloat32(20, p.toEnd, true)
  v.setFloat32(24, -0.25, true) // volante
  v.setFloat32(28, 1, true) // acelerador
  v.setInt32(44, 3, true) // segunda
  v.setInt32(56, p.slot ?? 6, true)
  v.setFloat32(60, p.kmh ?? 90, true)
  v.setFloat32(64, p.x, true)
  v.setFloat32(68, 150, true)
  v.setFloat32(72, 1188, true) // altura
  v.setFloat32(136, 6500, true)
  return b
}

describe('parseRbr', () => {
  test('lee cada campo en su sitio', () => {
    const p = parseRbr(packet({ steps: 100, raceTime: 12.5, toEnd: 800, x: -358, kmh: 120 }))!
    expect(p).toMatchObject({ steps: 100, stage: 539, raceTime: 12.5, toEnd: 800, steer: -0.25, gas: 1, gear: 3, slot: 6, kmh: 120, x: -358, z: 150, rpm: 6500 })
    expect(gearLabel(RBR_SIM, p.gear)).toBe('2')
    expect(gearLabel(RBR_SIM, 0)).toBe('R')
  })
  test('ignora paquetes de otro tamaño', () => {
    expect(parseRbr(new Uint8Array(663))).toBeUndefined()
  })
})

describe('tramo de RBR de principio a fin', () => {
  test('salida, meta con su tiempo y un reinicio posterior que no añade otro', async () => {
    let udp!: (m: object) => void
    vi.stubGlobal('window', { petrolTelemetry: { onPacket: () => () => 0, onEvent: () => () => 0, onUdp: (cb: typeof udp) => ((udp = cb), () => 0) } })
    startTelemetry()
    const names = { car: 'Porsche 911 GT3 RS (2010) RGT', track: 'Laitse Rallypark' }
    let ts = 0
    const send = (p: Parameters<typeof packet>[0]) => udp({ tag: 'rbr', bytes: packet(p), ts: (ts += 100), ...names })

    send({ steps: 1, raceTime: 0, toEnd: 1500, x: 10, kmh: 0 })
    for (let i = 1; i <= 300; i++) send({ steps: 1 + i, raceTime: i * 0.2, toEnd: 1500 - i * 5, x: 10 + i * 5 })
    for (let i = 1; i <= 40; i++) send({ steps: 301 + i, raceTime: 60, toEnd: -i * 5, x: 1510 + i * 5 }) // rodando tras la meta
    await vi.waitFor(() => expect(getTelemetryStatus().recorded, JSON.stringify(getTelemetryStatus())).toBe(1))

    const times = async () => (await listActivities()).flatMap((a) => a.lapTimes ?? [])
    expect(await times()).toEqual([60000])
    const [activity] = await listActivities()
    expect(activity.simulator).toBe(RBR_SIM)
    expect((await listCircuits())[0]).toMatchObject({ name: 'Laitse Rallypark', sim: RBR_SIM, kind: 'stage', lengthKm: 1.5 })
    expect((await listVehicles())[0]).toMatchObject({ make: 'Porsche', model: '911 GT3 RS (2010) RGT' })

    // segundo intento abandonado a mitad y reiniciado: cuenta como abandonado, sin tiempo
    send({ steps: 1, raceTime: 0, toEnd: 1500, x: 10, kmh: 0 })
    for (let i = 1; i <= 100; i++) send({ steps: 1 + i, raceTime: i * 0.2, toEnd: 1500 - i * 5, x: 10 + i * 5 })
    send({ steps: 1, raceTime: 0, toEnd: 1500, x: 10, kmh: 0 })
    await vi.waitFor(() => expect(getTelemetryStatus().abandoned, JSON.stringify(getTelemetryStatus())).toBe(1))
    expect(await times()).toEqual([60000])
    vi.unstubAllGlobals()
  })
})

describe('nombres desde los archivos del juego', () => {
  const { createRbrNames } = createRequire(import.meta.url)('../../../desktop/rbr.cjs') as {
    createRbrNames(findRoot: () => string | undefined): (msg: Buffer) => { car?: string; track?: string }
  }

  test('coche de la ranura y tramo por su número; en BTB (41), el que apunta RallySimFans si la longitud cuadra', () => {
    const root = mkdtempSync(join(tmpdir(), 'rbr-'))
    mkdirSync(join(root, 'Cars'))
    mkdirSync(join(root, 'Maps'))
    mkdirSync(join(root, 'rsfdata', 'cache'), { recursive: true })
    writeFileSync(join(root, 'Cars', 'Cars.ini'), '[Car00]\r\nFileName = "Cars\\xsara\\xsara.sgc"\r\n\r\n[Car06]\r\nCarName = Porsche 911 GT3 RS (2010) RGT\r\nFileName = "Cars\\P\\P.sgc"\r\n')
    writeFileSync(join(root, 'Maps', 'Tracks.ini'), '[Map04]\r\nStageName = "Harwood"\r\nLength = 6.0\r\n')
    writeFileSync(join(root, 'rsfdata', 'cache', 'stages_data.json'), JSON.stringify([{ id: '41', name: "Cote D'Arbroz", length: '4500' }, { id: '1077', name: 'Lebanon Rally SSS RPM', length: '2330' }]))
    writeFileSync(join(root, 'rsfdata', 'cache', 'recent.ini'), '[PracticeCar]\r\nid = 50\r\n\r\n[PracticeStage]\r\nid = 1077\r\n')
    const names = createRbrNames(() => root)
    const msg = (stage: number, slot: number, toEnd: number) => Buffer.from(packet({ steps: 1, stage, slot, raceTime: 0, toEnd, x: 1 }))

    expect(names(msg(41, 6, 2325))).toEqual({ car: 'Porsche 911 GT3 RS (2010) RGT', track: 'Lebanon Rally SSS RPM' })
    expect(names(msg(4, 0, 6000))).toEqual({ car: 'xsara', track: 'Harwood' }) // sin lista de RallySimFans: Tracks.ini
    expect(names(msg(41, 6, 4490)).track).toBe("Cote D'Arbroz") // la longitud no cuadra con el apuntado
    expect(names(msg(41, 0, 9000)).track).toBe('Tramo BTB de 9.0 km')
    rmSync(root, { recursive: true })
  })
})
