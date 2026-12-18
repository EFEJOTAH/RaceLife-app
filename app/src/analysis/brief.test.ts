import { expect, test } from 'vitest'
import { styleBrief } from './driveStyle'
import type { LapProfile } from './profile'
import { sessionBrief } from './sessionBrief'

/** Una recta con una curva lenta en el medio; `apex` es la velocidad del vértice y `late` mueve la frenada. */
function lap(apex: number, late = 0, rpm = false): LapProfile {
  const n = 200
  const speed: number[] = [], brake: number[] = [], gas: number[] = [], steer: number[] = [], gear: number[] = [], t: number[] = [], x: number[] = [], z: number[] = []
  let ms = 0
  for (let i = 0; i < n; i++) {
    const d = Math.abs(i - 100 - late)
    const v = Math.min(200, apex + d * 4)
    speed.push(v)
    brake.push(i >= 80 + late && i < 100 + late ? 0.9 - (i - 80 - late) * 0.04 : 0)
    gas.push(i < 80 + late || i > 104 + late ? 1 : 0)
    steer.push(Math.abs(i - 100) < 10 ? 0.5 : 0)
    gear.push(v > 150 ? 5 : 2)
    x.push(i * 5)
    z.push(0)
    ms += (5 / (v / 3.6)) * 1000
    t.push(Math.round(ms))
  }
  return { step: 5, length: 995, speed, brake, gas, steer, gear, t, x, z, ...(rpm ? { rpm: speed.map((v) => 5000 + v * 20) } : {}) }
}

test('la sesión da la media, la regularidad y la vuelta ideal', () => {
  const laps = [lap(80), lap(70), lap(90), lap(75)].map((profile, i) => ({ ms: profile.t.at(-1)!, profile, lap: i + 1 }))
  const text = sessionBrief(laps)
  expect(text).toContain('4 vueltas a ritmo')
  expect(text).toContain('Vuelta ideal')
  expect(text).toContain('Curvas donde eres menos regular')
})

test('con una sola vuelta no hay regularidad que contar', () => {
  expect(sessionBrief([{ ms: 50000, profile: lap(80) }])).toContain('Solo hay una vuelta válida')
})

test('el estilo cuenta gas, freno, trail braking y salida', () => {
  const text = styleBrief(lap(80, 0, true))
  expect(text).toMatch(/a gas a fondo/)
  expect(text).toMatch(/Frenada: .* en 1 de 1/)
  expect(text).toContain('Salida')
  expect(text).toContain('Motor: pico de')
  expect(styleBrief({ ...lap(80), origin: [0, 0] })).toBe('')
})

test('la lista de vueltas marca las que no valen y la mejor', async () => {
  const { lapList } = await import('./sessionBrief')
  const text = lapList([59868, 88335, 86235], [false, true, true])
  expect(text).toContain('vuelta 1: 0:59.868 (sin telemetría guardada')
  expect(text).toContain('vuelta 3: 1:26.235 (la mejor)')
  expect(text).toContain('vuelta 2: 1:28.335 (a 2.10 s de la mejor)')
})

test('la tabla por curva da una columna por vuelta', async () => {
  const { cornerTable } = await import('./sessionBrief')
  const laps = [lap(80), lap(70), lap(90)].map((profile, i) => ({ ms: profile.t.at(-1)!, profile, lap: i + 1 }))
  const text = cornerTable(laps)
  expect(text).toContain('vueltas 1, 2, 3')
  expect(text).toMatch(/curva 1: vértice 80\/70\/90 km\/h/)
})
