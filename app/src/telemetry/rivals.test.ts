import { expect, test } from 'vitest'
import { createRivals, rivalsText } from './rivals'

const R = 200
const LAP = 60 // s por vuelta en un círculo de 200 m de radio (21 m/s)
const at = (turns: number, off = 0) => ({ x: R * Math.cos(2 * Math.PI * (turns + off)), z: R * Math.sin(2 * Math.PI * (turns + off)) })

/** Una vuelta completa para que conozca el trazado, y luego `secs` segundos más con los rivales. */
function drive(secs: number, rivals: (t: number) => number[], rv = createRivals()) {
  let ts = 0
  for (let t = 0; t <= LAP; t += 0.1, ts += 100) { const p = at(t / LAP); rv.me(p.x, p.z, ts) }
  rv.lap(LAP * 1000)
  for (let t = 0; t <= secs; t += 0.5, ts += 500) {
    const p = at(t / LAP)
    for (let k = 0; k < 5; k++) { const q = at((t + k * 0.1) / LAP); rv.me(q.x, q.z, ts + k * 100) }
    rv.me(p.x, p.z, ts)
    rv.rivals(rivals(t), ts)
  }
  return { rv, ts }
}
const car = (slot: number, off: number, rate = 1) => (t: number) => { const p = at((t * rate) / LAP, off); return [slot, p.x, p.z] }

test('sin vuelta completa no puede medir huecos', () => {
  const rv = createRivals()
  expect(rv.near(0)).toBeUndefined()
  expect(rivalsText(rv.near(0))).toContain('todavía no puedo medir')
})
test('un coche a 5 s delante y otro a 3 s detrás', () => {
  const { rv, ts } = drive(10, (t) => [...car(3, 5 / LAP)(t), ...car(7, -3 / LAP)(t)])
  const n = rv.near(ts)!
  expect(n.ahead.map((g) => [g.slot, g.gap])).toEqual([[3, 5]])
  expect(n.behind.map((g) => [g.slot, g.gap])).toEqual([[7, 3]])
  expect(n.ahead[0].meters).toBeGreaterThan(100)
  expect(n.ahead[0].trend).toBeUndefined() // 10 s no bastan para una tendencia
})
test('si el de delante va más lento el hueco se acorta y se dice cuánto por vuelta', () => {
  // el hueco baja 1/30 s cada segundo: 2 s por vuelta
  const { rv, ts } = drive(40, car(3, 5 / LAP, 1 - 1 / 30 / 1.0 * (1 / 1)))
  const g = rv.near(ts)!.ahead[0]
  expect(g.trend).toBeGreaterThan(-2.4)
  expect(g.trend).toBeLessThan(-1.6)
  expect(rivalsText(rv.near(ts))).toMatch(/lo estás alcanzando 2,0 s por vuelta/)
})
test('el de detrás que se aleja, y uno en boxes (lejos del trazado) se ignora', () => {
  const pit = (t: number) => [9, R + 80 + t * 0, 0]
  const { rv, ts } = drive(40, (t) => [...car(7, -3 / LAP, 1 - 1 / 30)(t), ...pit(t)])
  const n = rv.near(ts)!
  expect(n.behind.length).toBe(1)
  expect(n.behind[0].trend).toBeGreaterThan(0)
  expect(n.ahead).toEqual([])
})
test('si deja de llegar información, no inventa rivales', () => {
  const { rv, ts } = drive(10, car(3, 5 / LAP))
  expect(rv.near(ts + 20_000)).toEqual({ ahead: [], behind: [] })
})
