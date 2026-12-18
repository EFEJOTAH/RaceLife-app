import { describe, expect, test } from 'vitest'
import { applyAlpha, maskToUint8 } from './cutout'

describe('applyAlpha', () => {
  test('la máscara pasa a ser el canal alfa y no toca el color', () => {
    const px = new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 255])
    applyAlpha(px, [0, 200])
    expect(Array.from(px)).toEqual([10, 20, 30, 0, 40, 50, 60, 200])
  })

  test('una máscara más corta o más larga que la imagen no se sale de los límites', () => {
    const px = new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 255])
    applyAlpha(px, [10])
    expect(px[3]).toBe(10)
    expect(px[7]).toBe(255) // sin máscara para ese píxel: se deja como estaba
    const px2 = new Uint8ClampedArray([1, 2, 3, 255])
    expect(() => applyAlpha(px2, [5, 6, 7, 8])).not.toThrow()
    expect(px2[3]).toBe(5)
  })
})

describe('maskToUint8', () => {
  test('pasa valores 0–1 a 0–255 y recorta lo que se sale', () => {
    expect(Array.from(maskToUint8([0, 0.5, 1, 1.4, -0.2]))).toEqual([0, 128, 255, 255, 0])
  })

  test('valores raros (NaN) quedan transparentes', () => {
    expect(Array.from(maskToUint8([Number.NaN]))).toEqual([0])
  })
})

import { frameLayout } from './cutout'

describe('frameLayout', () => {
  const W = 640
  const H = 320

  test('un coche ancho ocupa casi todo el ancho, centrado y apoyado en el suelo del lienzo', () => {
    const f = frameLayout(900, 300, W, H)
    expect(f.w).toBeLessThanOrEqual(W * 0.92 + 0.5)
    expect(f.w).toBeCloseTo(W * 0.92, 0)
    expect(f.x + f.w / 2).toBeCloseTo(W / 2, 0)
    expect(f.y + f.h).toBeCloseTo(H * 0.86, 0)
    expect(f.w / f.h).toBeCloseTo(3, 1) // no se deforma
  })

  test('un coche alto se limita por la altura', () => {
    const f = frameLayout(200, 400, W, H)
    expect(f.h).toBeLessThanOrEqual(H * 0.74 + 0.5)
    expect(f.w / f.h).toBeCloseTo(0.5, 1)
  })

  test('la sombra va bajo el coche, centrada, y cabe en el lienzo', () => {
    const f = frameLayout(900, 300, W, H)
    expect(f.shadow.cx).toBeCloseTo(W / 2, 0)
    expect(f.shadow.cy).toBeGreaterThan(f.y + f.h * 0.9)
    expect(f.shadow.cy + f.shadow.ry).toBeLessThanOrEqual(H)
    expect(f.shadow.rx).toBeLessThanOrEqual(W / 2)
  })

  test('dimensiones raras no dan NaN', () => {
    const f = frameLayout(0, 0, W, H)
    expect(Number.isFinite(f.x) && Number.isFinite(f.w) && Number.isFinite(f.h)).toBe(true)
  })
})
