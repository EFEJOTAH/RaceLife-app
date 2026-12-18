import { describe, expect, it } from 'vitest'
import { lanyardLayout } from './lanyardLayout'

describe('lanyardLayout (proporciones de DiRT 2)', () => {
  const l = lanyardLayout(100, 58)

  it('la anilla mide 0,86 de la ranura y sale por encima del canto', () => {
    expect(2 * (l.ry + l.tube)).toBeCloseTo(86, 0)
    expect(l.ringTop - l.tube).toBeLessThan(-25)
  })

  it('sujeta la funda: el fondo de la anilla pasa por el centro del agujero, mitad por delante y mitad por detrás', () => {
    expect(l.ringY + l.ry).toBeCloseTo(l.slotY, 5)
    expect(l.ringX).toBe(0)
    expect(l.ringZ).toBe(0)
    expect(l.bottom - l.tube).toBeCloseTo(l.slotY, 5)
  })

  it('apila de abajo arriba: anilla, mosquetón, giratorio, ojo y cinta cosida', () => {
    expect(l.hookTop).toBeLessThan(l.ringTop)
    expect(l.barY).toBeLessThan(l.hookTop)
    expect(l.sewnTop).toBeLessThan(l.barY)
    expect(l.top).toBe(l.sewnTop)
  })
})
