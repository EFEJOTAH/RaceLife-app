import 'fake-indexeddb/auto'
import { expect, test, vi } from 'vitest'
import { listActivities, listCircuits } from '../db/repo'
import { getTelemetryStatus, startTelemetry } from './bridge'
import { recordLap } from './record'
import { createRun } from './run'

const game = 'Assetto Corsa Rally'
const car = 'skoda_fabia_rs_rally2'
const track = 'alsace_la_mossig'

test('un tramo con la longitud mal medida (35 km en 2:30) se guarda igual y corrige el circuito', async () => {
  // así quedó el circuito de verdad: un primer registro con la distancia de varios intentos sumada
  const long = createRun()
  for (let d = 10; d <= 35000; d += 10) long.sample({ dist: d, x: d, z: 1, kmh: 100, ts: d * 10 })
  await recordLap({ lap: 0, ms: 150018, car, driver: '' }, { car, driver: '', track, trackConfig: '' }, new Date(), game, long.lap())
  expect((await listCircuits())[0].lengthKm).toBeGreaterThan(30)

  let emit!: (e: object) => void
  vi.stubGlobal('window', { petrolTelemetry: { onPacket: () => () => 0, onEvent: (cb: (e: object) => void) => ((emit = cb), () => 0) } })
  startTelemetry()
  emit({ type: 'sample', game, ts: 0, dist: 0, x: 0, z: 0, kmh: 0 }) // menú: no cuenta
  for (let d = 170; d <= 5070; d += 10) emit({ type: 'sample', game, ts: d * 30, dist: d, x: -2900 + d, z: 900, kmh: 120 })
  emit({ type: 'stageEnd', reason: 'frozen', game, car, track, ms: 144626 })
  await vi.waitFor(() => expect(getTelemetryStatus().stageNote, JSON.stringify(getTelemetryStatus())).toMatch(/Tramo terminado/))

  expect((await listActivities()).flatMap((a) => a.lapTimes ?? [])).toContain(144626)
  expect((await listCircuits())[0].lengthKm).toBeCloseTo(4.9, 0) // medido otra vez
  vi.unstubAllGlobals()
})
