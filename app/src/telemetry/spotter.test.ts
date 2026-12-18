import { expect, test } from 'vitest'
import { createCaller, createSpotter, PHRASES, type Call } from './spotter'

const watch = (steps: [number, number, number][]): [number, Call][] => {
  const c = createCaller()
  const out: [number, Call][] = []
  for (const [t, left, right] of steps) {
    const call = c.observe({ nowS: t, active: true, left, right })
    if (call) out.push([t, call])
  }
  return out
}

test('un coche a la izquierda, sigue ahí cada 4 s y se libera', () => {
  const steps: [number, number, number][] = []
  for (let t = 0; t <= 9; t += 0.1) steps.push([Math.round(t * 10) / 10, t < 8 ? 1 : 0, 0])
  const calls = watch(steps)
  expect(calls.map(([, c]) => c)).toEqual(['carLeft', 'stillThere', 'stillThere', 'clearLeft'])
  expect(calls[1][0]).toBeCloseTo(4, 0)
  expect(calls[3][0]).toBeCloseTo(8.2, 0) // 0,15 s de espera antes de liberar
})
test('tres en paralelo: uno a cada lado, y se libera todo a la vez', () => {
  const calls = watch([[0, 0, 0], [0.1, 1, 0], [0.2, 1, 1], [0.5, 1, 1], [1, 1, 1], [1.1, 0, 0], [1.4, 0, 0]])
  expect(calls.map(([, c]) => c)).toEqual(['carLeft', 'inTheMiddle', 'clearAllRound'])
})
test('dos coches a un lado se dicen desde el otro', () => {
  expect(watch([[0, 0, 0], [0.1, 2, 0]]).map(([, c]) => c)).toEqual(['threeWideOnRight'])
  expect(watch([[0, 0, 0], [0.1, 0, 2]]).map(([, c]) => c)).toEqual(['threeWideOnLeft'])
})
test('si no vas rodando no dice nada y olvida lo anterior', () => {
  const c = createCaller()
  expect(c.observe({ nowS: 0, active: false, left: 1, right: 0 })).toBeUndefined()
  expect(c.observe({ nowS: 0.1, active: true, left: 1, right: 0 })).toBe('carLeft')
  expect(c.observe({ nowS: 0.2, active: false, left: 1, right: 0 })).toBeUndefined()
  expect(c.observe({ nowS: 0.3, active: true, left: 1, right: 0 })).toBe('carLeft')
})
test('frases en español', () => {
  expect(PHRASES.carLeft).toBe('Coche a la izquierda')
  expect(PHRASES.clearAllRound).toBe('Todo libre')
})

/** Yo voy hacia +z a 20 m/s; el eje x crece hacia mi derecha. Un rival se pone a mi lado y luego se queda atrás. */
function drive(rival: (t: number, me: number) => [number, number] | undefined, steps = 100) {
  let now = 0
  const s = createSpotter(() => now)
  const calls: [number, Call][] = []
  for (let i = 0; i < steps; i++) {
    const t = i / 10
    now = t
    s.motion(72, 0)
    const me = 20 * t
    const r = rival(t, me)
    const call = s.update([0, me], r ? [7, r[0], r[1]] : [], t * 1000)
    if (call) calls.push([t, call])
  }
  return { calls, s }
}
test('el spotter ve un coche en paralelo a la izquierda y luego libre', () => {
  // casi a mi altura, a 3 m a la izquierda (x negativo), con mi misma velocidad un rato y luego frena
  const { calls } = drive((t, me) => (t < 5 ? [-3, me + 2] : [-3, me + 2 - (t - 5) * 12]))
  expect(calls.map(([, c]) => c)).toEqual(['carLeft', 'stillThere', 'clearLeft'])
})
test('el mismo coche a la derecha se dice a la derecha', () => {
  const { calls } = drive((t, me) => (t < 5 ? [3, me + 2] : [3, me + 2 - (t - 5) * 12]))
  expect(calls.map(([, c]) => c)[0]).toBe('carRight')
})
test('un coche que adelanta a toda velocidad no es un coche al lado', () => {
  const { calls } = drive((t, me) => [-3, me - 60 + t * 40], 40) // se acerca a 20 m/s por encima
  expect(calls.length).toBe(0)
})
test('parado (menos de 36 km/h) no avisa', () => {
  let now = 0
  const s = createSpotter(() => now)
  const calls: Call[] = []
  for (let i = 0; i < 30; i++) {
    now = i / 10
    s.motion(20, 0)
    const c = s.update([0, i * 0.5], [7, -3, i * 0.5], now * 1000)
    if (c) calls.push(c)
  }
  expect(calls).toEqual([])
})
test('aprende de qué lado crece el eje x con el giro y el volante', () => {
  let now = 0
  const s = createSpotter(() => now)
  // giro a la derecha en un mundo con z al frente y x a la derecha: heading (0,1) → (1,0)
  for (let i = 0; i < 40; i++) {
    now = i / 10
    const a = (i / 40) * (Math.PI / 2)
    s.motion(72, 0.3)
    s.update([20 * 1 * Math.sin(a) * 4, 20 * Math.cos(a) * 4 + i], [], now * 1000)
  }
  expect(s.state().active).toBe(true)
})
