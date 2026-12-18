import { describe, expect, it } from 'vitest'
import { uprightAngle } from '../lib/cutout'
import { baseModel, rankKeys } from './keyPhoto'

describe('llave del coche', () => {
  it('un coche de carreras busca la llave del modelo de calle', () => {
    expect(baseModel('Fiesta Rally2')).toBe('Fiesta')
    expect(baseModel('911 GT3 R')).toBe('911')
    expect(baseModel('Delta HF Integrale')).toBe('Delta HF Integrale')
  })

  it('se queda con llaves de la marca y descarta fundas, maquetas y fotos del coche', () => {
    const list = [
      'Porsche 911 1:18 diecast key edition',
      'Porsche 911 silicone key cover',
      'Porsche 911 GT3 2021 side view',
      'BMW key fob original',
      'Porsche key shell replacement',
      'OEM Porsche 911 smart key fob',
    ].map((title, i) => ({ url: `https://x.test/${i}`, title, source: 'web' as const }))
    expect(rankKeys(list, { make: 'Porsche', model: '911 GT3 R' }).map((c) => c.title)).toEqual(['OEM Porsche 911 smart key fob', 'Porsche key shell replacement'])
  })

  it('pone derecha una llave tumbada o en diagonal', () => {
    const shape = (inside: (x: number, y: number) => boolean) => {
      const px = new Uint8ClampedArray(40 * 40 * 4)
      for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) if (inside(x, y)) px[(y * 40 + x) * 4 + 3] = 255
      return uprightAngle(px, 40, 40)
    }
    expect(Math.abs(shape((x, y) => x >= 4 && x < 36 && y >= 18 && y < 22))).toBeCloseTo(Math.PI / 2)
    expect(shape((x, y) => y >= 4 && y < 36 && x >= 18 && x < 22)).toBeCloseTo(0)
    expect(shape((x, y) => Math.abs(x - y) < 3)).toBeCloseTo(Math.PI / 4)
    expect(shape((x, y) => (x - 20) ** 2 + (y - 20) ** 2 < 100)).toBe(0)
  })
})
