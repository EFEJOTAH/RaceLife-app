import { describe, expect, test } from 'vitest'
import { reachedFinish } from './stageEnd'

describe('reachedFinish', () => {
  test('con la longitud conocida hace falta el 95 %', () => {
    expect(reachedFinish(4.6, 4400)).toBe(true) // 95,6 %
    expect(reachedFinish(4.6, 4300)).toBe(false) // 93,5 %
    expect(reachedFinish(4.6, 2517)).toBe(false) // a mitad: abandonado
  })
  test('un tramo nuevo (sin longitud conocida) se da por terminado a partir de un kilómetro', () => {
    expect(reachedFinish(undefined, 4500)).toBe(true)
    expect(reachedFinish(undefined, 1000)).toBe(true)
    expect(reachedFinish(undefined, 800)).toBe(false)
  })
})
