import { expect, test } from 'vitest'
import { createLiveCoach, DEFAULT_FOCUS, type Attempt, type CoachFocus } from './liveCoach'
import type { LapProfile } from './profile'

// recta a 200, frenada de 500 m a 600 m hasta 80, y vuelve a 200
const speedAt = (m: number) => (m < 500 ? 200 : m < 600 ? 200 - (m - 500) * 1.2 : Math.min(200, 80 + (m - 600) * 0.8))
const n = 301
const at = Array.from({ length: n }, (_, i) => i * 5)
const ref: LapProfile = {
  step: 5,
  length: 1500,
  speed: at.map(speedAt),
  brake: at.map((m) => (m >= 500 && m < 600 ? 1 : 0)),
  gas: at.map((m) => (m >= 500 && m < 620 ? 0 : 1)),
  steer: at.map(() => 0),
  gear: at.map(() => 3),
  t: at.map((m) => m * 25),
  x: at,
  z: at.map(() => 0),
}
const lap = (coach: ReturnType<typeof createLiveCoach>, brakeFrom: number, gear = 3) => {
  const said: string[] = []
  for (const m of at) {
    const s = coach({ m, ms: m * 26, kmh: speedAt(m), gear, gas: m >= brakeFrom && m < 620 ? 0 : 1, brake: m >= brakeFrom && m < 600 ? 1 : 0 })
    if (s.say) said.push(s.say)
  }
  return said
}
const second = (patch: Partial<CoachFocus>, brakeFrom = 450, gear = 3) => {
  const coach = createLiveCoach(ref, { ...DEFAULT_FOCUS, ...patch })
  lap(coach, brakeFrom, gear)
  return lap(coach, brakeFrom, gear)
}

test('en la primera vuelta avisa de dónde se frena', () => {
  expect(lap(createLiveCoach(ref, DEFAULT_FOCUS), 500)).toEqual([expect.stringMatching(/^En la curva 1, frena en \d+ metros\.$/)])
})
test('en la siguiente dice qué hacer distinto', () => {
  expect(second({})).toEqual(['En la curva 1, frena 50 metros más tarde.'])
  expect(second({}, 530)).toEqual(['En la curva 1, frena 30 metros antes.'])
})
test('si lo hiciste como la referencia, calla', () => {
  expect(second({}, 500)).toEqual([])
})
test('une varias cosas, hasta el máximo elegido', () => {
  expect(second({ words: 2 }, 450, 2)).toEqual(['En la curva 1, frena 50 metros más tarde y usa la tercera marcha en el vértice.'])
  expect(second({ words: 1 }, 450, 2)).toEqual(['En la curva 1, frena 50 metros más tarde.'])
})
test('cuánto dice', () => {
  expect(second({ amount: 'medium' }, 450, 2)).toEqual(['Frena 50 metros más tarde y usa la tercera marcha en el vértice.'])
  expect(second({ amount: 'minimal' }, 450, 2)).toEqual(['50 metros más tarde, en tercera.'])
  expect(second({ detail: false })).toEqual(['En la curva 1, frena más tarde.'])
})
test('solo los temas elegidos', () => {
  expect(second({ topics: ['gear'] }, 450, 2)).toEqual(['En la curva 1, usa la tercera marcha en el vértice.'])
  expect(second({ topics: [] })).toEqual([])
})
// curva a la derecha en el plano x,z: recta hasta 560 m y luego un arco de radio 60
const bend = (r: number) => at.map((m) => {
  if (m < 560) return [m, 60 - r]
  const a = Math.min(Math.PI, (m - 560) / 60)
  return [560 + r * Math.sin(a), 60 - r * Math.cos(a)]
})
const curved: LapProfile = { ...ref, x: bend(60).map((p) => p[0]), z: bend(60).map((p) => p[1]), steer: at.map((m) => (m >= 560 && m < 750 ? 0.4 : 0)) }
const through = (radius: number, steer: number, topics: CoachFocus['topics']) => {
  const coach = createLiveCoach(curved, { ...DEFAULT_FOCUS, before: false, topics })
  const path = bend(radius)
  const said: string[] = []
  at.forEach((m, k) => {
    const s = coach({ m, ms: m * 25, kmh: speedAt(m), gear: 3, gas: m >= 500 && m < 620 ? 0 : 1, brake: m >= 500 && m < 600 ? 1 : 0, x: path[k][0], z: path[k][1], steer: m >= 560 && m < 750 ? steer : 0 })
    if (s.say) said.push(s.say)
  })
  return said.join(' ')
}
test('trazada: por fuera y por dentro de la referencia', () => {
  expect(through(65, 0.4, ['line'])).toMatch(/pégate \d metros más al vértice/)
  expect(through(55, 0.4, ['line'])).toMatch(/abre \d metros más en el vértice/)
  expect(through(60, 0.4, ['line'])).toBe('')
})
test('dirección: más o menos volante que la referencia', () => {
  expect(through(60, 0.6, ['steer'])).toContain('gira menos el volante')
  expect(through(60, 0.2, ['steer'])).toContain('gira más el volante')
})
test('puede hablar al salir de la curva', () => {
  expect(lap(createLiveCoach(ref, { ...DEFAULT_FOCUS, before: false }), 450)).toEqual(['En la curva 1, frena 50 metros más tarde.'])
})
test('con peores curvas calla en las que no lo son', () => {
  const loss = (lossMs: number): Attempt => ({ maxBrake: 1, minKmh: 80, brakeAt: 450, lossMs })
  const coach = createLiveCoach(ref, { ...DEFAULT_FOCUS, worst: 1 }, new Map([[1, loss(10)], [9, loss(900)]]))
  expect(lap(coach, 450)).toEqual([])
})
test('el margen se elige, y si ya no da tiempo se calla', () => {
  const coach = createLiveCoach(ref, { ...DEFAULT_FOCUS, leadM: 400 })
  let from = -1
  for (const m of at) if (from < 0 && coach({ m, ms: m * 25, kmh: 200, gas: 1, brake: 0 }).say) from = m
  expect(500 - from).toBeGreaterThan(380)
  expect(createLiveCoach(ref, DEFAULT_FOCUS)({ m: 470, ms: 11750, kmh: 200, gas: 1, brake: 0 }).say).toBeUndefined()
})
const withPedal = (brake: (m: number) => number) => {
  const coach = createLiveCoach(ref, { ...DEFAULT_FOCUS, before: false, topics: ['brake'] })
  const said: string[] = []
  for (const m of at) {
    const s = coach({ m, ms: m * 26, kmh: speedAt(m), gear: 3, gas: brake(m) ? 0 : 1, brake: brake(m) })
    if (s.say) said.push(s.say)
  }
  return said
}
test('un toque al freno antes de la curva no cuenta como la frenada', () => {
  expect(withPedal((m) => (m === 400 || (m >= 500 && m < 600) ? 1 : 0))).toEqual([])
})
test('aflojar el pie a media frenada no la parte en dos', () => {
  expect(withPedal((m) => (m < 450 || m >= 600 ? 0 : m === 470 ? 0.06 : 1))).toEqual(['En la curva 1, frena 50 metros más tarde.'])
})
test('una frase larga empieza antes que una corta', () => {
  const startOf = (amount: CoachFocus['amount']) => {
    const loss: Attempt = { maxBrake: 0.5, minKmh: 60, brakeAt: 420, apexGear: 1, lossMs: 500 }
    const coach = createLiveCoach(ref, { ...DEFAULT_FOCUS, leadM: 100, words: 3, amount }, new Map([[1, loss]]))
    for (const m of at) if (coach({ m, ms: m * 25, kmh: 200, gas: 1, brake: 0 }).say) return m
    return -1
  }
  expect(startOf('full')).toBeGreaterThan(0)
  expect(startOf('full')).toBeLessThan(startOf('minimal'))
})
const spoken = (focus: Partial<CoachFocus>, notes?: Map<number, string>) => {
  const coach = createLiveCoach(ref, { ...DEFAULT_FOCUS, ...focus }, new Map(), notes)
  const said: string[] = []
  for (const m of at) {
    const s = coach({ m, ms: m * 25, kmh: 200, gas: 1, brake: 0 })
    if (s.say) said.push(s.say)
  }
  return said
}
test('la vuelta guiada narra la curva', () => {
  expect(spoken({ guided: true, before: false })[0]).toMatch(/^Curva 1: frena al \d+ por ciento.*en el vértice\.$/)
})
test('entrenando otra curva no habla de esta', () => {
  expect(spoken({ only: 99 })).toEqual([])
})
test('dice tu referencia visual con el aviso', () => {
  expect(spoken({}, new Map([[1, 'el árbol']]))[0]).toContain('Tu referencia: el árbol.')
})
test('da la diferencia de tiempo en cada punto', () => {
  expect(createLiveCoach(ref, DEFAULT_FOCUS)({ m: 1000, ms: 26000, kmh: 200, gas: 1, brake: 0 }).deltaMs).toBe(1000)
})
