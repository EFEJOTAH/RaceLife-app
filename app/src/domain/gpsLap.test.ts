import { describe, expect, it } from 'vitest'
import { createLapTimer, sectorsOf, toLatLon, toVbo, type Gate, type GpsFix } from './gpsLap'

const ORIGIN: [number, number] = [40, -3]
const R = 100 // circuito redondo de ~628 m
const LAP_M = 2 * Math.PI * R

/** Posiciones a 1 Hz dando vueltas (en sentido antihorario) a `speed` metros por segundo, empezando 40 m antes de la meta. */
function drive(metres: number, speed: number, t0 = 0, from = -40): GpsFix[] {
  const out: GpsFix[] = []
  for (let s = 0; s * speed <= metres; s++) {
    const a = (from + s * speed) / R
    const [lat, lon] = toLatLon(ORIGIN, R * Math.cos(a), R * Math.sin(a))
    out.push({ lat, lon, ts: t0 + s * 1000, speed, accuracy: 5 })
  }
  return out
}

/** La meta en el ángulo 0 del círculo, pasando hacia el norte. */
const META: Gate = (() => {
  const [lat, lon] = toLatLon(ORIGIN, R, 0)
  return { lat, lon, heading: Math.PI / 2 }
})()

const run = (timer: ReturnType<typeof createLapTimer>, fixes: GpsFix[]) => fixes.map((f) => timer.push(f).lap).filter((l) => !!l)

describe('cronómetro GPS', () => {
  it('cuenta las vueltas interpolando el cruce de la meta', () => {
    const laps = run(createLapTimer({ mode: 'loop', start: META }), drive(LAP_M * 3 + 80, 20))
    expect(laps).toHaveLength(3)
    for (const l of laps) {
      expect(Math.abs(l.ms - (LAP_M / 20) * 1000)).toBeLessThan(150)
      expect(l.profile.origin).toBeDefined()
      expect(l.maxKmh).toBeCloseTo(72, 0)
      expect(sectorsOf(l.profile, l.ms).reduce((a, b) => a + b, 0)).toBe(l.ms)
    }
  })

  it('da la diferencia en vivo contra la vuelta de referencia', () => {
    const [ref] = run(createLapTimer({ mode: 'loop', start: META }), drive(LAP_M + 80, 20))
    const slow = createLapTimer({ mode: 'loop', start: META, ref: ref.profile })
    for (const f of drive(40 + LAP_M / 2, 18)) slow.push(f)
    // a media vuelta, a 18 m/s en vez de 20, se han perdido unos 1,7 s
    expect(slow.state().deltaMs).toBeGreaterThan(1200)
    expect(slow.state().deltaMs).toBeLessThan(2300)
  })

  it('cronometra un tramo de punto a punto', () => {
    const point = (m: number): [number, number] => toLatLon(ORIGIN, 0, m)
    const gate = (m: number): Gate => ({ lat: point(m)[0], lon: point(m)[1], heading: Math.PI / 2 })
    const timer = createLapTimer({ mode: 'sprint', start: gate(0), finish: gate(500) })
    const fixes = Array.from({ length: 40 }, (_, s) => ({ lat: point(-30 + s * 20)[0], lon: point(-30 + s * 20)[1], ts: s * 1000, speed: 20, accuracy: 5 }))
    const laps = run(timer, fixes)
    expect(laps).toHaveLength(1)
    expect(Math.abs(laps[0].ms - 25000)).toBeLessThan(100)
    expect(timer.state().running).toBe(false)
  })

  it('permite poner la meta en marcha y vale desde ese momento', () => {
    const timer = createLapTimer({ mode: 'loop' })
    const fixes = drive(LAP_M * 2 + 100, 20)
    fixes.slice(0, 3).forEach((f) => timer.push(f))
    expect(timer.mark('start')).toBe(true)
    expect(timer.state().running).toBe(true)
    expect(run(timer, fixes.slice(3)).length).toBeGreaterThanOrEqual(1)
  })

  it('ignora las posiciones imprecisas', () => {
    const timer = createLapTimer({ mode: 'loop', start: META })
    timer.push({ lat: 40, lon: -3, ts: 0, speed: 10, accuracy: 200 })
    expect(timer.state().pos).toBeUndefined()
  })

  it('exporta VBO con la latitud en minutos y la longitud positiva al oeste', () => {
    const [lap] = run(createLapTimer({ mode: 'loop', start: META }), drive(LAP_M + 80, 20))
    const vbo = toVbo([{ profile: lap.profile, startedAt: Date.UTC(2026, 11, 9, 10, 30, 0) }])
    expect(vbo).toContain('[column names]\r\nsats time lat long velocity heading height')
    const first = vbo.split('[data]\r\n')[1].split('\r\n')[0].split(' ')
    expect(first[1]).toBe('103000.000')
    expect(Number(first[2])).toBeCloseTo(40 * 60, 0)
    expect(Number(first[3])).toBeCloseTo(3 * 60, 0)
    expect(Number(first[4])).toBeCloseTo(72, 0)
  })
})
