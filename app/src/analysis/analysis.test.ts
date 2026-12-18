import { describe, expect, test } from 'vitest'
import { analyzeLap, detectCorners } from './corners'
import { buildProfile, type LapProfile, type RawFrame } from './profile'

type C = { at: number; vmin: number; brakeDist: number; exitDist: number; peak?: number }

/** Vuelta sintética: recta a 250 km/h con curvas donde se frena hasta `vmin` y se vuelve a acelerar. */
function gen(corners: C[], length = 3000, step = 5): LapProfile {
  const n = Math.floor(length / step) + 1
  const p: LapProfile = { step, length, speed: [], brake: [], gas: [], steer: [], gear: [], t: [], x: [], z: [] }
  let t = 0
  for (let i = 0; i < n; i++) {
    const d = i * step
    let v = 250
    let brake = 0
    let gas = 1
    for (const c of corners) {
      if (d >= c.at - c.brakeDist && d < c.at) {
        v = 250 + ((c.vmin - 250) * (d - (c.at - c.brakeDist))) / c.brakeDist
        brake = c.peak ?? 0.8
        gas = 0
      } else if (d >= c.at && d < c.at + c.exitDist) {
        v = c.vmin + ((250 - c.vmin) * (d - c.at)) / c.exitDist
        gas = 0.6
      }
    }
    if (i > 0) t += (step / (v / 3.6)) * 1000
    p.speed.push(v)
    p.brake.push(brake)
    p.gas.push(gas)
    p.steer.push(0)
    p.gear.push(4)
    p.t.push(Math.round(t))
    p.x.push(d)
    p.z.push(0)
  }
  return p
}

const ref = gen([
  { at: 600, vmin: 90, brakeDist: 120, exitDist: 120 },
  { at: 1500, vmin: 120, brakeDist: 100, exitDist: 100 },
  { at: 2400, vmin: 80, brakeDist: 130, exitDist: 130 },
])

describe('detectCorners', () => {
  test('encuentra una curva por cada bajada de velocidad, en su sitio', () => {
    const cs = detectCorners(ref)
    expect(cs).toHaveLength(3)
    ;[600, 1500, 2400].forEach((at, i) => expect(Math.abs(cs[i].apex * 5 - at)).toBeLessThanOrEqual(10))
  })

  test('cada curva empieza a frenar antes del vértice y acaba después', () => {
    for (const c of detectCorners(ref)) {
      expect(c.brakeStart).toBeLessThan(c.apex)
      expect(c.end).toBeGreaterThan(c.apex)
      expect(c.brakeEnd).toBeLessThanOrEqual(c.apex)
    }
  })

  test('una recta sin curvas no da ninguna', () => {
    expect(detectCorners(gen([]))).toEqual([])
  })

  test('una pequeña bajada de velocidad no cuenta como curva', () => {
    expect(detectCorners(gen([{ at: 1000, vmin: 240, brakeDist: 50, exitDist: 50 }]))).toEqual([])
  })
})

describe('analyzeLap', () => {
  test('dos vueltas iguales no pierden nada y no dan consejos', () => {
    const r = analyzeLap(ref, ref)
    expect(r.totalLossMs).toBe(0)
    expect(r.corners.every((c) => c.lossMs === 0 && c.tips.length === 0)).toBe(true)
  })

  test('frenar más tarde y llegar más lento al vértice se detecta y cuesta tiempo', () => {
    const lap = gen([
      { at: 600, vmin: 90, brakeDist: 120, exitDist: 120 },
      { at: 1500, vmin: 100, brakeDist: 70, exitDist: 100 }, // frena 30 m más tarde y pasa 20 km/h más lento
      { at: 2400, vmin: 80, brakeDist: 130, exitDist: 130 },
    ])
    const r = analyzeLap(lap, ref)
    const c2 = r.corners[1]
    expect(c2.tips.join(' ')).toMatch(/30 m más tarde/)
    expect(c2.tips.join(' ')).toMatch(/20 km\/h más lento/)
    expect(c2.lossMs).toBeGreaterThan(50)
    expect(Math.abs(r.corners[0].lossMs)).toBeLessThan(20)
    expect(Math.abs(r.corners[2].lossMs)).toBeLessThan(20)
    expect(r.totalLossMs).toBeGreaterThan(50)
  })

  test('una curva más rápida que la referencia gana tiempo', () => {
    const lap = gen([
      { at: 600, vmin: 90, brakeDist: 120, exitDist: 120 },
      { at: 1500, vmin: 120, brakeDist: 100, exitDist: 60 }, // sale antes a fondo
      { at: 2400, vmin: 80, brakeDist: 130, exitDist: 130 },
    ])
    const r = analyzeLap(lap, ref)
    expect(r.corners[1].lossMs).toBeLessThan(-30)
    expect(r.corners[1].phases.exit).toBeLessThan(0)
  })

  test('una curva sin pareja en la referencia lo dice y no inventa tiempos', () => {
    const lap = gen([{ at: 600, vmin: 90, brakeDist: 120, exitDist: 120 }, { at: 1000, vmin: 60, brakeDist: 80, exitDist: 80 }])
    const r = analyzeLap(lap, ref)
    const extra = r.corners.find((c) => Math.abs(c.apexM - 1000) < 15)!
    expect(extra.lossMs).toBe(0)
    expect(extra.tips[0]).toMatch(/no aparece/)
  })
})

describe('buildProfile', () => {
  const frames = (n: number, dt = 100, v = 100): RawFrame[] =>
    Array.from({ length: n }, (_, i) => ({ d: i * ((v / 3.6) * (dt / 1000)), t: 5000 + i * dt, kmh: v, gas: 1, brake: 0, steer: 0, gear: 3, x: i, z: 0 }))

  test('remuestrea cada 5 m con el tiempo contado desde el inicio de la vuelta', () => {
    const p = buildProfile(frames(400))!
    expect(p.step).toBe(5)
    expect(p.t[0]).toBe(0)
    expect(p.speed.every((s) => s === 100)).toBe(true)
    // 100 km/h = 27,78 m/s → 5 m cada 180 ms
    expect(p.t[10]).toBeGreaterThan(1750)
    expect(p.t[10]).toBeLessThan(1850)
  })

  test('una vuelta demasiado corta o con pocas muestras no vale', () => {
    expect(buildProfile(frames(10))).toBeUndefined()
    expect(buildProfile(frames(30, 100, 10))).toBeUndefined() // 30 muestras a 10 km/h: menos de 300 m
  })

  test('un teletransporte del coche parte la vuelta y no deja una raya recta', () => {
    const f = frames(400)
    for (let i = 0; i < 5; i++) f[i] = { ...f[i], x: 5000 + i, z: 5000, kmh: 0 } // el coche espera lejos y luego aparece en la salida
    const p = buildProfile(f)!
    expect(Math.max(...p.x)).toBeLessThan(1000)
    expect(Math.min(...p.speed)).toBe(100)
  })

  test('ignora muestras con la distancia hacia atrás y valores no numéricos', () => {
    const f = frames(400)
    f[100] = { ...f[100], d: 5 } // salto atrás
    f[200] = { ...f[200], kmh: Number.NaN }
    const p = buildProfile(f)!
    expect(p.speed.every(Number.isFinite)).toBe(true)
    expect(p.t.every((x, i) => i === 0 || x >= p.t[i - 1])).toBe(true)
  })
})
