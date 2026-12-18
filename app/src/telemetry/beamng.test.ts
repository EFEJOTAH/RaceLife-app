import { describe, expect, test } from 'vitest'
import { createBeamNg, parseOutGauge, parseOutSim } from './beamng'
import { createLapDetector } from './lapDetector'

const gauge = (o: { car?: string; kmh?: number; gas?: number; brake?: number; gear?: number; size?: number } = {}) => {
  const v = new DataView(new ArrayBuffer(o.size ?? 96))
  for (const [i, c] of (o.car ?? 'etk8').split('').entries()) v.setUint8(4 + i, c.charCodeAt(0))
  v.setUint8(10, o.gear ?? 4)
  v.setFloat32(12, (o.kmh ?? 100) / 3.6, true)
  v.setFloat32(16, 5000, true)
  v.setFloat32(48, o.gas ?? 0.5, true)
  v.setFloat32(52, o.brake ?? 0, true)
  return new Uint8Array(v.buffer)
}
const sim = (x: number, y: number, size = 68) => {
  const v = new DataView(new ArrayBuffer(size))
  v.setFloat32(52, x, true)
  v.setFloat32(56, y, true)
  v.setFloat32(60, 1.2, true)
  return new Uint8Array(v.buffer)
}

describe('parseOutGauge / parseOutSim', () => {
  test('lee el coche, la velocidad en km/h, la marcha y los pedales', () => {
    const g = parseOutGauge(gauge({ car: 'pick', kmh: 72, gas: 0.8, brake: 0.2, gear: 3 }))!
    expect(g.car).toBe('pick')
    expect(g.gear).toBe(3)
    expect(g.kmh).toBeCloseTo(72, 3)
    expect(g.gas).toBeCloseTo(0.8, 4)
    expect(g.brake).toBeCloseTo(0.2, 4)
  })
  test('acepta 92 y 96 bytes y rechaza otros tamaños', () => {
    expect(parseOutGauge(gauge({ size: 92 }))).toBeDefined()
    expect(parseOutGauge(new Uint8Array(50))).toBeUndefined()
  })
  test('OutSim: la posición va en los bytes 52–63, con 64 o 68 bytes', () => {
    const p = parseOutSim(sim(12.5, -40, 64))!
    expect(p.x).toBe(12.5)
    expect(p.y).toBe(-40)
    expect(p.z).toBeCloseTo(1.2, 4)
    expect(parseOutSim(sim(1, 2, 68))).toBeDefined()
    expect(parseOutSim(new Uint8Array(10))).toBeUndefined()
  })
  test('MotionSim: 88 bytes que empiezan por BNG1, con la posición justo después', () => {
    const v = new DataView(new ArrayBuffer(88))
    for (const [i, c] of 'BNG1'.split('').entries()) v.setUint8(i, c.charCodeAt(0))
    v.setFloat32(4, 100, true)
    v.setFloat32(8, -7.5, true)
    v.setFloat32(12, 3, true)
    expect(parseOutSim(new Uint8Array(v.buffer))).toEqual({ x: 100, y: -7.5, z: 3 })
    expect(parseOutSim(new Uint8Array(88))).toBeUndefined()
  })
})

/** Un coche que da vueltas a un círculo de `r` metros a `kmh`, con una muestra cada `dtMs`. */
function* drive(laps: number, r = 300, kmh = 100, dtMs = 50) {
  const w = kmh / 3.6 / r // rad/s
  const total = (laps * 2 * Math.PI) / w
  for (let t = 0; t <= total * 1000 + 3000; t += dtMs) yield { ts: t, x: r * Math.cos((w * t) / 1000), z: r * Math.sin((w * t) / 1000) }
}
const LAP_MS = ((2 * Math.PI * 300) / (100 / 3.6)) * 1000 // 67 858 ms

describe('createLapDetector', () => {
  test('cuenta cada vuelta de un circuito con el tiempo correcto', () => {
    const d = createLapDetector()
    const laps: number[] = []
    for (const s of drive(3)) {
      const l = d.update({ ...s, kmh: 100 })
      if (l) laps.push(l.ms)
    }
    expect(laps.length).toBeGreaterThanOrEqual(2)
    for (const ms of laps) expect(Math.abs(ms - LAP_MS)).toBeLessThan(15) // el cruce se calcula entre muestras
  })

  test('con pocas muestras por segundo el instante del cruce sale igual de afinado', () => {
    const d = createLapDetector()
    const laps: number[] = []
    for (const s of drive(3, 300, 100, 230)) {
      const l = d.update({ ...s, kmh: 100 })
      if (l) laps.push(l.ms)
    }
    expect(laps.length).toBeGreaterThanOrEqual(2)
    for (const ms of laps) expect(Math.abs(ms - LAP_MS)).toBeLessThan(25)
  })

  test('el coche parado no fija la salida y una recta que no vuelve nunca da vuelta', () => {
    const d = createLapDetector()
    for (let t = 0; t < 5000; t += 50) expect(d.update({ x: 0, z: 0, ts: t, kmh: 0 })).toBeUndefined()
    for (let t = 5000; t < 60000; t += 50) expect(d.update({ x: (t - 5000) * 0.03, z: 0, ts: t, kmh: 100 })).toBeUndefined()
  })

  test('volver pronto al punto de salida sin recorrer una vuelta entera no cuenta', () => {
    const d = createLapDetector()
    d.update({ x: 0, z: 0, ts: 0, kmh: 80 })
    for (let t = 50; t < 8000; t += 50) {
      const a = Math.sin((t / 8000) * Math.PI) * 200 // se aleja 200 m y vuelve: unos 400 m en total
      expect(d.update({ x: a, z: 0, ts: t, kmh: 80 })).toBeUndefined()
    }
  })
})

describe('createBeamNg', () => {
  test('junta los dos paquetes en una muestra por cada posición y detecta la vuelta con el coche', () => {
    const frames: number[] = []
    const laps: Array<{ ms: number; car: string }> = []
    const b = createBeamNg({ frame: (s) => frames.push(s.ts!), lap: (l) => laps.push({ ms: l.ms, car: l.car }) })
    b.sim(sim(1, 1), 0) // sin OutGauge todavía no se emite nada
    expect(frames).toEqual([])
    for (const s of drive(2)) {
      b.gauge(gauge({ car: 'etk8', kmh: 100 }))
      b.sim(sim(s.x, s.z), s.ts)
    }
    expect(laps.length).toBeGreaterThanOrEqual(1)
    expect(laps[0].car).toBe('etk8')
    expect(Math.abs(laps[0].ms - LAP_MS)).toBeLessThan(120)
    // 50 ms entre paquetes: no se pierde ninguno
    const gaps = frames.slice(1).map((t, i) => t - frames[i])
    expect(Math.min(...gaps)).toBe(50)
    expect(Math.max(...gaps)).toBe(50)
  })
})
