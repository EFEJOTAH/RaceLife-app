import 'fake-indexeddb/auto'
import { describe, expect, test, vi } from 'vitest'
import { listActivities } from '../db/repo'
import { getTelemetryStatus, startTelemetry } from './bridge'

describe('tiempo del tramo (AC Rally)', () => {
  test('cronómetro parado y después el tiempo oficial: queda un solo tiempo, el oficial; el siguiente intento no se traga', async () => {
    let emit!: (e: object) => void
    vi.stubGlobal('window', { petrolTelemetry: { onPacket: () => () => 0, onEvent: (cb: (e: object) => void) => ((emit = cb), () => 0) } })
    startTelemetry()
    const game = 'Assetto Corsa Rally'
    const base = { game, car: 'lancia_delta', track: 'alsace_obersteigen' }
    const drive = (m: number) => {
      for (let d = 0; d <= m; d += 20) emit({ type: 'sample', game, ts: d * 20, dist: d, x: d, z: 1, kmh: 90 })
    }

    drive(1500)
    emit({ type: 'stageEnd', reason: 'frozen', ...base, ms: 83000 })
    await vi.waitFor(() => expect(getTelemetryStatus().recorded, JSON.stringify(getTelemetryStatus())).toBe(1))
    emit({ type: 'lap', ...base, lap: 1, ms: 93000 })
    await vi.waitFor(() => expect(getTelemetryStatus().lastLapMs).toBe(93000))
    expect((await listActivities()).flatMap((a) => a.lapTimes ?? [])).toEqual([93000])
    expect(getTelemetryStatus().recorded).toBe(1)

    // un reinicio del intento siguiente se trata como tal (antes se ignoraba como si fuera el del tramo ya guardado)
    drive(600)
    emit({ type: 'stageEnd', ...base, ms: 30000 })
    await vi.waitFor(() => expect(getTelemetryStatus().abandoned).toBe(1))
    vi.unstubAllGlobals()
  })
})
