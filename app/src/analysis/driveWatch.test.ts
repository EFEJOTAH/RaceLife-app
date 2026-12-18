import { expect, test } from 'vitest'
import { createDriveWatch, type Incident, type PhysFrame } from './driveWatch'

const R = 0.34
/** Conduce una secuencia a 60 cuadros por segundo: `at(t)` da lo que hace el piloto y el coche en el segundo t. */
function drive(secs: number, at: (t: number) => Partial<PhysFrame> & { kmh: number }, warm = true): Incident[] {
  const watch = createDriveWatch()
  const out: Incident[] = []
  const frame = (t: number, extra: Partial<PhysFrame> & { kmh: number }): PhysFrame => {
    const v = extra.kmh / 3.6
    const given = Object.fromEntries(Object.entries(extra).filter(([, x]) => x !== undefined))
    return { ms: t * 1000, gas: 0, brake: 0, steer: 0, gear: 4, w: [v / R, v / R, v / R, v / R], beta: 0, dmg: [0, 0, 0, 0, 0], ...given } as PhysFrame
  }
  // un par de segundos recto para que el coche aprenda lo que es «rodar sin patinar»
  if (warm) for (let t = -3; t < 0; t += 1 / 60) watch(frame(t, { kmh: at(0).kmh }))
  for (let t = 0; t < secs; t += 1 / 60) {
    const hit = watch(frame(t, at(t)))
    if (hit) out.push(hit)
  }
  return out
}
const lockOf = (v: number, which: number[]) => (t: number) => {
  void t
  const w = [v / R, v / R, v / R, v / R]
  which.forEach((i) => (w[i] = 2))
  return w
}

test('rodar recto, frenar y girar con normalidad no dice nada', () => {
  expect(drive(4, (t) => ({ kmh: 200 - t * 20, brake: t > 1 ? 0.7 : 0, gas: t > 1 ? 0 : 1, steer: t > 2 ? 0.3 : 0, beta: t > 2 ? 4 : 0 }))).toEqual([])
})
test('una rueda delantera que deja de girar al frenar es un bloqueo, con su causa', () => {
  const said = drive(3, (t) => ({ kmh: 160, brake: Math.min(0.9, Math.max(0, (t - 1) * 1.2)), w: t > 1.3 ? lockOf(160 / 3.6, [0])(t) : undefined, steer: t > 1.3 ? 0.4 : 0 }))
  expect(said).toHaveLength(1)
  expect(said[0].kind).toBe('lock')
  expect(said[0].text).toMatch(/Bloqueo de la rueda delantera izquierda/)
  expect(said[0].text).toMatch(/volante girado/)
})
test('pisar el freno de golpe se dice', () => {
  const said = drive(3, (t) => ({ kmh: 160, brake: t > 1 ? 1 : 0, w: t > 1.1 ? lockOf(160 / 3.6, [0, 1])(t) : undefined }))
  expect(said[0].text).toMatch(/Bloqueo de las dos delanteras.*de golpe/)
})
test('bloquear las traseras habla del reparto de frenos', () => {
  const said = drive(3, (t) => ({ kmh: 160, brake: t > 1 ? 0.8 : 0, w: t > 1.3 ? lockOf(160 / 3.6, [2, 3])(t) : undefined }), true)
  expect(said[0].text).toMatch(/traseras/)
})
test('ir de lado más de 50 grados es un trompo, y se explica por lo que hacías', () => {
  const said = drive(4, (t) => ({ kmh: 120, gas: t > 1 ? 1 : 0.3, steer: 0.5, beta: t > 1.2 ? 70 : 3 }))
  expect(said).toHaveLength(1)
  expect(said[0].kind).toBe('spin')
  expect(said[0].text).toMatch(/^Trompo\. Diste gas de golpe/)
})
test('un trompo viniendo de frenar con volante habla del eje trasero', () => {
  const said = drive(4, (t) => ({ kmh: 120, brake: t > 0.5 && t < 1.3 ? 0.7 : 0, steer: 0.4, beta: t > 1.2 ? 80 : 2 }))
  expect(said[0].text).toMatch(/Frenabas fuerte con el volante girado/)
})
test('levantar de golpe en la curva', () => {
  const said = drive(4, (t) => ({ kmh: 120, gas: t < 0.8 ? 1 : 0, steer: 0.4, beta: t > 1.2 ? 80 : 2 }))
  expect(said[0].text).toMatch(/Levantaste el pie/)
})
test('marcha atrás no es un trompo', () => {
  expect(drive(3, () => ({ kmh: 30, gear: -1, beta: 175 }))).toEqual([])
})
test('una derrapada de 25 grados sostenida avisa una vez', () => {
  const said = drive(4, (t) => ({ kmh: 120, steer: 0.3, beta: t > 1 && t < 3 ? 25 : 2 }))
  expect(said).toHaveLength(1)
  expect(said[0].kind).toBe('slide')
})
test('un frenazo contra el muro es un choque, con la zona y la velocidad', () => {
  const said = drive(3, (t) => ({ kmh: t < 1.5 ? 140 : Math.max(0, 140 - (t - 1.5) * 1200), dmg: t > 1.52 ? [30, 0, 0, 0, 0] : [0, 0, 0, 0, 0] }))
  expect(said).toHaveLength(1)
  expect(said[0].kind).toBe('crash')
  expect(said[0].text).toMatch(/^Choque por delante a unos 14\d kilómetros por hora/)
})
test('un choque tras un trompo lo dice', () => {
  const said = drive(4, (t) => ({ kmh: t < 2.2 ? 100 : Math.max(0, 100 - (t - 2.2) * 900), beta: t > 1 ? 70 : 0, dmg: t > 2.22 ? [0, 0, 20, 0, 0] : [0, 0, 0, 0, 0] }))
  expect(said.map((s) => s.kind)).toEqual(['spin', 'crash'])
  expect(said[1].text).toMatch(/Venías de un trompo/)
})
test('volver a boxes desde el menú no es un choque', () => {
  expect(drive(2, (t) => ({ kmh: t < 1 ? 200 : 0 }))).toEqual([])
})
test('la memoria con basura no dispara nada', () => {
  expect(drive(2, () => ({ kmh: 418, beta: 400, w: [1e9, 0, 0, 0] }))).toEqual([])
})
