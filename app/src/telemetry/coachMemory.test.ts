import { beforeEach, expect, test, vi } from 'vitest'
import { loadMemory, saveMemory } from './coachMemory'

const store = new Map<string, string>()
beforeEach(() => {
  store.clear()
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) })
})

test('lo aprendido vuelve, solo para su circuito y coche', () => {
  const memory = new Map([[3, { maxBrake: 0.8, minKmh: 92, lossMs: 410, brakeAt: 1210 }]])
  saveMemory('monza|gt3', memory)
  expect(loadMemory('monza|gt3')).toEqual(memory)
  expect(loadMemory('spa|gt3').size).toBe(0)
})
test('datos rotos se ignoran', () => {
  store.set('racelife.coach.memory', JSON.stringify({ a: [[1, { maxBrake: 'x' }], 'basura'], b: 7 }))
  expect(loadMemory('a').size).toBe(0)
  expect(loadMemory('b').size).toBe(0)
  store.set('racelife.coach.memory', '{')
  expect(loadMemory('a').size).toBe(0)
})
