import { expect, test } from 'vitest'
import { learnSpot, repeatNote, spotsText } from './coachLearn'

const off = { kind: 'off' as const, corner: 5, cause: 'entry' as const, overKmh: 20, lateM: 12 }

test('la primera vez no hay nada que recordar; la segunda, sí, con el margen medio', () => {
  const one = learnSpot(undefined, off)
  expect(repeatNote(one)).toBeUndefined()
  expect(repeatNote(learnSpot(one, { ...off, overKmh: 10, lateM: 8 }))).toBe('Es la 2ª vez en esta curva. Sueles llegar 15 kilómetros por hora pasado y frenar 10 metros tarde: fija un punto de frenada antes y respétalo.')
})
test('sin velocidad medida, solo dice la causa habitual', () => {
  const s = learnSpot(learnSpot(undefined, { kind: 'spin', corner: 2, cause: 'exit', overKmh: 0 }), { kind: 'spin', corner: 2, cause: 'exit', overKmh: 0 })
  expect(repeatNote(s)).toBe('Es la 2ª vez en esta curva. Casi siempre por abrir el gas de golpe.')
})
test('dónde te sales más: ordenado por veces', () => {
  const l = { 3: learnSpot(undefined, { ...off, corner: 3 }), 5: learnSpot(learnSpot(undefined, off), off) }
  expect(spotsText(l)).toBe('Donde más se te va: la curva 5, 2 veces por entrar pasado de velocidad; la curva 3, 1 vez por entrar pasado de velocidad.')
  expect(spotsText({})).toBeUndefined()
})
