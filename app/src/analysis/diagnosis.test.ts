import { expect, test } from 'vitest'
import { diagnosis } from './diagnosis'
import type { LapProfile } from './profile'

type Opt = { slope?: number; brakeAt?: number; release?: number; apexSpeed?: number; gasAt?: number; fullAt?: number; dip?: boolean; shake?: boolean; peak?: number }
/** Recta, una curva con vértice en el punto 100 y recta: se le puede estropear cada fase. */
function lap(o: Opt = {}): LapProfile {
  const n = 220, step = 5
  const brakeAt = o.brakeAt ?? 80, release = o.release ?? 100, apexSpeed = o.apexSpeed ?? 80, gasAt = o.gasAt ?? 101, fullAt = o.fullAt ?? 108
  const speed: number[] = [], brake: number[] = [], gas: number[] = [], steer: number[] = [], t: number[] = [], gear: number[] = []
  let ms = 0
  for (let i = 0; i < n; i++) {
    const v = i < brakeAt ? 200 : i < 100 ? 200 - ((200 - apexSpeed) * (i - brakeAt)) / (100 - brakeAt) : Math.min(200, apexSpeed + Math.max(0, i - Math.max(100, gasAt)) * (o.slope ?? 6))
    speed.push(v)
    brake.push(i >= brakeAt && i < release ? o.peak ?? 0.9 : 0)
    gas.push(i < brakeAt ? 1 : i < gasAt ? 0 : o.dip && i > gasAt + 2 && i < gasAt + 5 ? 0.1 : i >= fullAt ? 1 : (i - gasAt) / (fullAt - gasAt))
    steer.push(i >= 90 && i <= 120 ? 0.5 + (o.shake && i > 100 ? (i % 2 ? 0.2 : -0.2) : 0) : 0)
    gear.push(3)
    ms += (step / (v / 3.6)) * 1000
    t.push(Math.round(ms))
  }
  return { step, length: n * step, speed, brake, gas, steer, gear, t, x: speed.map((_, i) => i * step), z: speed.map(() => 0) }
}
const best = lap()

test('una vuelta igual que la mejor no tiene errores', () => {
  expect(diagnosis(lap(), best)).toContain('no hay ninguna curva que pierda')
})
test('frenar tarde y llegar lento al vértice se nombra con sus números', () => {
  const text = diagnosis(lap({ brakeAt: 88, apexSpeed: 70 }), best)
  expect(text).toMatch(/FRENADA TARDÍA QUE NO COMPENSA: frenaste 40 m más tarde/)
  expect(text).toContain('a 70 km/h en vez de 80')
})
test('soltar el freno de golpe antes del vértice', () => {
  const text = diagnosis(lap({ release: 90, apexSpeed: 74 }), best)
  expect(text).toMatch(/FRENO SOLTADO DE GOLPE/)
})
test('tardar en el gas a la salida', () => {
  const text = diagnosis(lap({ gasAt: 106, fullAt: 125, slope: 4 }), best)
  expect(text).toMatch(/GAS A FONDO TARDE|TRAMO SIN PEDALES/)
})
test('el gas a trompicones y las correcciones de volante se detectan', () => {
  expect(diagnosis(lap({ dip: true, fullAt: 104, slope: 3 }), best)).toMatch(/GAS A TROMPICONES/)
  expect(diagnosis(lap({ shake: true, apexSpeed: 75, gasAt: 104, fullAt: 118, slope: 4 }), best)).toMatch(/CORRECCIONES DE VOLANTE/)
})
test('el error que se repite en las vueltas anteriores se marca, y el que más repites se destaca', () => {
  const bad = lap({ brakeAt: 88, apexSpeed: 70 })
  expect(diagnosis(bad, best, [bad, bad])).toContain('ya te pasó en 2 de las 2 vueltas anteriores')
})
test('una vuelta de GPS (sin pedales) no se diagnostica', () => {
  expect(diagnosis({ ...lap({ brakeAt: 88, apexSpeed: 70 }), origin: [0, 0] }, best)).toBe('')
})
test('vueltas de otro trazado o con saltos de tiempo no se diagnostican', () => {
  const bad = lap({ brakeAt: 88, apexSpeed: 70 })
  expect(diagnosis({ ...bad, length: best.length * 2 }, best)).toBe('')
  expect(diagnosis({ ...bad, t: bad.t.map((v, i) => (i > 100 ? v + 12000 : v)) }, best)).toBe('')
})
