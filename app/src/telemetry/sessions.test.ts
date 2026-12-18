import { describe, expect, test } from 'vitest'
import type { TelemetrySession } from '../domain/types'
import { createSessionRecorder, type LiveSample } from './sessions'

const sample = (over: Partial<LiveSample> = {}): LiveSample => ({ game: 'Assetto Corsa', kmh: 100, gas: 0.5, brake: 0, steer: -0.25, gear: 3, dist: 0, ...over })

function setup() {
  const saved: TelemetrySession[] = []
  const rec = createSessionRecorder(async (s) => void saved.push(s), () => ({ car: 'Mazda MX-5', track: 'Monza' }))
  /** Una sesión de `seconds` segundos, una muestra cada 100 ms, acelerando de 0 a 200 km/h. */
  const drive = (seconds: number, t0 = 0, game = 'Assetto Corsa') => {
    for (let ms = 0; ms <= seconds * 1000; ms += 100) rec.sample(sample({ game, kmh: (ms / (seconds * 1000)) * 200, dist: ms }), t0 + ms)
    return t0 + seconds * 1000
  }
  return { rec, saved, drive }
}

describe('createSessionRecorder', () => {
  test('guarda la sesión al terminar, con una muestra cada 0,25 s, la velocidad máxima y la distancia', () => {
    const { rec, saved, drive } = setup()
    drive(60)
    rec.end()
    expect(saved).toHaveLength(1)
    const s = saved[0]
    expect(s).toMatchObject({ game: 'Assetto Corsa', car: 'Mazda MX-5', track: 'Monza', maxKmh: 200 })
    // con datos cada 100 ms y un paso mínimo de 250 ms, se guarda una cada 300 ms: unas 200 en un minuto (no los 600 de entrada)
    expect(s.frames.length).toBeGreaterThan(190)
    expect(s.frames.length).toBeLessThan(210)
    expect(s.frames[1]).toEqual([0.3, 1, 50, 0, -25, 3]) // segundos, km/h, acelerador %, freno %, dirección %, marcha
    expect(s.distanceKm).toBeCloseTo(60, 0)
  })

  test('una sesión de menos de medio minuto no se guarda', () => {
    const { rec, saved, drive } = setup()
    drive(10)
    rec.end()
    expect(saved).toHaveLength(0)
  })

  test('si el juego deja de mandar datos, la sesión se cierra sola', () => {
    const { rec, saved, drive } = setup()
    const end = drive(60)
    rec.tick(end + 2000)
    expect(saved).toHaveLength(0)
    rec.tick(end + 7000)
    expect(saved).toHaveLength(1)
  })

  test('cambiar de juego empieza otra sesión', () => {
    const { rec, saved, drive } = setup()
    const end = drive(60)
    drive(60, end + 1000, 'BeamNG.drive')
    rec.end()
    expect(saved.map((s) => s.game)).toEqual(['Assetto Corsa', 'BeamNG.drive'])
  })
})
