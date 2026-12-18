import { describe, expect, test } from 'vitest'
import { mapPoints } from './record'
import type { LapRun } from './run'

const run = (xs: number[], zs: number[]): LapRun => ({ distanceM: 1000, trace: [], maxKmh: 100, profile: { step: 5, length: 1000, speed: [], brake: [], gas: [], steer: [], gear: [], t: [], x: xs, z: zs } })

describe('mapPoints', () => {
  test('descarta (0,0) y saltos imposibles', () => {
    const xs = [0, 10, 20, 5000, 30, 40]
    const zs = [0, 0, 0, 5000, 0, 0]
    const pts = mapPoints(run(xs, zs))
    expect(pts.length).toBe(4) // quedan 10, 20, 30, 40
    expect(Math.max(...pts.map((p) => Math.abs(p[1]))) * 111320).toBeLessThan(50)
  })
})
