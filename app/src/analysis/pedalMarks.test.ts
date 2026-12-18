import { expect, test } from 'vitest'
import { pedalMarks, pedalRuns } from './pedalMarks'
import type { LapProfile } from './profile'

const n = 100
const fill = (f: (i: number) => number) => Array.from({ length: n }, (_, i) => f(i))
const p = {
  step: 5, speed: fill(() => 150),
  brake: fill((i) => (i === 10 ? 1 : i >= 40 && i < 55 ? 0.8 : 0)),
  gas: fill((i) => (i >= 40 && i < 63 ? 0 : 1)),
} as unknown as LapProfile

test('frenada, suelta y acelerador; un toque no cuenta', () => {
  expect(pedalMarks(p)).toEqual([{ kind: 'brake', i: 40 }, { kind: 'release', i: 55 }, { kind: 'gas', i: 63 }])
})
test('los trozos cubren la vuelta sin huecos', () => {
  const runs = pedalRuns(p)
  expect(runs[0].from).toBe(0)
  expect(runs.at(-1)!.to).toBe(n - 1)
  runs.slice(1).forEach((r, k) => expect(r.from).toBe(runs[k].to))
})
