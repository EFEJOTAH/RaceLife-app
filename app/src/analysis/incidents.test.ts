import { expect, test } from 'vitest'
import { createIncidentWatch, createTyreWatch } from './incidents'
import type { CoachFrame } from './liveCoach'
import type { LapProfile } from './profile'

// recta de 1 km sobre el eje x, con una curva (frenada en 500 m, vértice en 600 m)
const n = 1001
const fill = (f: (i: number) => number) => Array.from({ length: n }, (_, i) => f(i))
const speed = (i: number) => (i < 500 || i > 700 ? 200 : 200 - 120 * (1 - Math.abs(i - 600) / 100))
const ref = {
  step: 1, length: n - 1,
  t: fill((i) => i * 25), speed: fill(speed), x: fill((i) => i), z: fill(() => 0),
  gas: fill((i) => (i >= 500 && i < 620 ? 0 : 1)), brake: fill((i) => (i >= 500 && i < 590 ? 0.9 : 0)),
  gear: fill(() => 3), steer: fill((i) => (i > 540 && i < 690 ? 0.6 : 0)), rpm: fill(() => 6000),
} as unknown as LapProfile

function drive(change: (f: CoachFrame) => Partial<CoachFrame>) {
  const watch = createIncidentWatch(ref)
  const said: string[] = []
  for (let m = 0; m < n; m += 5) {
    const f: CoachFrame = { m, ms: m * 25, kmh: speed(m), gas: ref.gas[m], brake: ref.brake[m], steer: ref.steer[m], x: m, z: 0 }
    const out = watch({ ...f, ...change(f) })
    if (out) said.push(out)
  }
  return said
}

test('una vuelta limpia no dice nada', () => {
  expect(drive(() => ({}))).toEqual([])
})
test('salirse de la trazada se avisa una sola vez', () => {
  const said = drive((f) => (f.m >= 800 ? { z: 25 } : {}))
  expect(said).toHaveLength(1)
  expect(said[0]).toMatch(/^Te has salido/)
})
test('salirse por entrar rápido: dice cuánto y cuántos metros antes frenar', () => {
  const said = drive((f) => (f.m >= 500 && f.m < 600 ? { kmh: f.kmh + 30 } : f.m >= 640 ? { z: 25 } : {}))
  expect(said[0]).toMatch(/^Te has salido en la curva 1\. Entraste 30 kilómetros por hora más rápido.*Frena unos \d+ metros antes/)
})
test('el aprendizaje añade su frase al aviso', () => {
  const watch = createIncidentWatch(ref, () => 'Es la 2ª vez en esta curva.')
  let said: string | undefined
  for (let m = 0; m < n; m += 5) said ??= watch({ m, ms: m * 25, kmh: speed(m), gas: ref.gas[m], brake: ref.brake[m], steer: ref.steer[m], x: m, z: m >= 640 ? 25 : 0 })
  expect(said).toMatch(/Es la 2ª vez en esta curva\.$/)
})
test('coordenadas de otro sistema no son una salida', () => {
  expect(drive(() => ({ z: 500 }))).toEqual([])
})
test('quedarse casi parado viniendo rápido es un trompo', () => {
  expect(drive((f) => (f.m >= 800 && f.m < 830 ? { kmh: 10 } : {}))[0]).toMatch(/^Trompo/)
})
test('contravolante con gas a la salida: trasera, por el gas', () => {
  const said = drive((f) => (f.m >= 640 && f.m < 680 ? { steer: -0.4, gas: 1, brake: 0 } : f.m > 540 && f.m < 640 ? { brake: 0 } : {}))
  expect(said[0]).toMatch(/de atrás en la curva 1.*gas/)
})
test('neumáticos: la media no tapa unas delanteras frías', () => {
  const watch = createTyreWatch()
  expect(watch([58, 48, 80, 67], 100)).toBe('Neumáticos de delante fríos, 48 grados el que menos. Ve con cuidado.')
  expect(watch([72, 66, 85, 80], 100)).toBeUndefined()
  expect(watch([75, 70, 88, 82], 100)).toMatch(/en temperatura/)
})
test('neumáticos: frío una vez, listo una vez', () => {
  const watch = createTyreWatch()
  expect([40, 45, 70, 80, 90].map((c) => watch(c, 100)?.split('.')[0])).toEqual(['Neumáticos fríos', undefined, undefined, 'Neumáticos en temperatura', undefined])
  expect(createTyreWatch()(0, 100)).toBeUndefined()
})
