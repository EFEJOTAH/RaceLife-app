import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Vehicle } from '../../domain/types'
import { KEY_FAMILIES, keyFamily, shelves, swing } from './KeyCabinet'

const car = (id: string, category?: string) => ({ id, category }) as Vehicle

describe('shelves', () => {
  it('pone una balda por categoría, ordenadas, y los coches sin categoría al final', () => {
    const result = shelves([car('a'), car('b', 'Rally'), car('c', 'GT3'), car('d', 'Rally')])
    expect(result.map(([name, cars]) => [name, cars.map((c) => c.id)])).toEqual([
      ['GT3', ['c']],
      ['Rally', ['b', 'd']],
      ['Sin categoría', ['a']],
    ])
  })
})

describe('keyFamily', () => {
  it('cambia la llave según la marca y la época', () => {
    expect([1975, 2003, 2021].map((y) => keyFamily('Porsche', y))).toEqual(['porsche-classic', 'porsche-flip', 'porsche-body'])
    expect([1978, 1988, 2001, 2015, 2022].map((y) => keyFamily('BMW', y))).toEqual(['classic', 'bmw-classic', 'bmw-diamond', 'bmw-smart', 'bmw-display'])
    expect(keyFamily('Mercedes-Benz', 2005)).toBe('merc-switch')
    expect(keyFamily('Škoda', 2010)).toBe('flip-vag')
    expect(keyFamily('Škoda')).toBe('skoda')
    expect(keyFamily('Mercedes-AMG')).toBe('merc-black')
    expect(keyFamily('Citroën', 2010)).toBe('citroen')
    expect(keyFamily('Opel', 2010)).toBe('flip-euro')
    expect(keyFamily('Marca Inventada')).toBe('smart')
  })

  it('sin año, la llave de hoy; con año, la de su época', () => {
    expect(keyFamily('Ferrari')).toBe('ferrari')
    expect(keyFamily('Ferrari', 2004, 'Fórmula 1')).toBe('pit-tag')
    expect([2005, 2015].map((y) => keyFamily('Ferrari', y))).toEqual(['ferrari-old', 'ferrari-red'])
  })

  it('cada llave tiene su foto', () => {
    expect(KEY_FAMILIES.filter((f) => !existsSync(`public/art/garage/key-${f}.webp`))).toEqual([])
  })
})

describe('swing', () => {
  it('el llavero empujado oscila a los dos lados y acaba quieto', () => {
    const p = { a: 0, v: 3 }
    let min = 0
    let max = 0
    for (let i = 0; i < 600; i++) {
      swing(p, 1 / 60, 30, 1.5)
      min = Math.min(min, p.a)
      max = Math.max(max, p.a)
    }
    expect(max).toBeGreaterThan(0.2)
    expect(min).toBeLessThan(-0.1)
    expect(Math.abs(p.a) + Math.abs(p.v)).toBeLessThan(0.01)
  })
})
