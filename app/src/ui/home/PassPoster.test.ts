import { describe, expect, it } from 'vitest'
import { nameLines } from './PassPoster'

describe('nameLines', () => {
  it('deja los nombres cortos en una línea y parte los largos sin perder texto', () => {
    expect(nameLines('Spa')).toEqual(['SPA'])
    expect(nameLines('Monte-Carlo SS1')).toHaveLength(2)
    const long = nameLines('Circuit de Barcelona-Catalunya')
    expect(long).toHaveLength(3)
    expect(long.join('').replace(/\s/g, '')).toBe('CIRCUITDEBARCELONA-CATALUNYA')
  })
})
