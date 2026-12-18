import { describe, expect, it } from 'vitest'
import { tiltFromOrientation, tiltFromPoint } from './usePlasticTilt'

describe('inclinación de la funda', () => {
  const r = { left: 100, top: 50, width: 200, height: 400 }
  it('el puntero en el centro la deja recta; en las esquinas llega al tope y no pasa de él', () => {
    expect(tiltFromPoint(200, 250, r)).toEqual({ x: 0, y: 0 })
    expect(tiltFromPoint(100, 50, r)).toEqual({ x: -1, y: -1 })
    expect(tiltFromPoint(900, 900, r)).toEqual({ x: 1, y: 1 })
  })
  it('el móvil se mide respecto a cómo lo sostienes', () => {
    const base = { gamma: 5, beta: 40 }
    expect(tiltFromOrientation(5, 40, base)).toEqual({ x: 0, y: 0 })
    expect(tiltFromOrientation(16, 29, base)).toEqual({ x: 0.5, y: -0.5 })
    expect(tiltFromOrientation(80, -30, base)).toEqual({ x: 1, y: -1 })
  })
})
