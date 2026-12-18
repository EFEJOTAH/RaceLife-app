import { expect, test } from 'vitest'
import { lapBrief } from './lapBrief'
import type { LapProfile } from './profile'

// recta, curva de radio 60 m y recta; `inside` desplaza la trazada hacia el centro de la curva
function lap(inside: number, apexKmh: number): LapProfile {
  const x: number[] = [], z: number[] = [], speed: number[] = [], brake: number[] = [], gas: number[] = [], t: number[] = []
  const r = 60 - inside
  for (let i = 0; i < 60; i++) { x.push(i * 5); z.push(inside) }
  for (let i = 1; i <= 38; i++) { const a = (i / 38) * Math.PI; x.push(295 + r * Math.sin(a)); z.push(60 - r * Math.cos(a)) }
  for (let i = 1; i <= 60; i++) { x.push(295 - i * 5); z.push(120 - inside) }
  let clock = 0
  for (let i = 0; i < x.length; i++) {
    const v = apexKmh + Math.min(130, Math.abs(i - 79) * 3)
    speed.push(v); brake.push(i > 40 && i < 70 ? 0.8 : 0); gas.push(i > 90 || i < 40 ? 1 : 0)
    t.push(clock); clock += (5 / (v / 3.6)) * 1000
  }
  return { step: 5, length: x.length * 5, speed, brake, gas, steer: x.map(() => 0), gear: x.map(() => 3), t, x, z }
}

test('cuenta frenada, vértice, pérdida y trazada', () => {
  const text = lapBrief({ ms: 52_000, profile: lap(6, 80) }, { ms: 50_000, profile: lap(0, 90) }, 'Brands Hatch, Porsche')
  expect(text).toContain('Brands Hatch, Porsche')
  expect(text).toContain('Curva 1: frena en el metro')
  expect(text).toContain('en 3ª')
  expect(text).toContain('Pierde')
  expect(text).toMatch(/vértice [\d.]+ m más por dentro/)
})
test('sin otra vuelta no compara', () => {
  expect(lapBrief({ ms: 52_000, profile: lap(0, 80) }, undefined, 'x')).toContain('No tiene otra vuelta')
})
