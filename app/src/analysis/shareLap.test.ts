import { expect, test } from 'vitest'
import { exportLap, parseLap } from './shareLap'
import type { LapTrace } from '../domain/types'

const a = Array.from({ length: 20 }, (_, i) => i)
const lap: LapTrace = { id: '1', activityId: 'a', lap: 1, circuitId: 'c', vehicleId: 'v', ms: 90000, date: '2026-12-17', at: 1, profile: { step: 5, length: 95, speed: a, brake: a, gas: a, steer: a, gear: a, t: a, x: a, z: a } }

test('una vuelta exportada se vuelve a leer igual', () => {
  expect(parseLap(exportLap(lap, 'Luis'))).toEqual({ driver: 'Luis', ms: 90000, date: '2026-12-17', profile: lap.profile })
})
test('rechaza archivos que no son vueltas', () => {
  expect(() => parseLap('hola')).toThrow()
  expect(() => parseLap('{"racelife":"vuelta","ms":1}')).toThrow()
  expect(() => parseLap(exportLap({ ...lap, profile: { ...lap.profile, gas: [1] } }, 'x'))).toThrow()
})
