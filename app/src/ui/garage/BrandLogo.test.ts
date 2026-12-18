import { describe, expect, it } from 'vitest'
import { logoFile } from './BrandLogo'

describe('logoFile', () => {
  it('encuentra el logo de marcas con y sin Simple Icons', () => {
    expect(logoFile('Hyundai')).toBe('hyundai.svg')
    expect(logoFile('Lotus')).toBe('lotus.png')
    expect(logoFile('Cupra')).toBe('cupra.png')
  })
  it('entiende nombres alternativos y con tildes o espacios', () => {
    expect(logoFile('Alfa')).toBe('alfa-romeo.svg')
    expect(logoFile('Alfa Romeo')).toBe('alfa-romeo.svg')
    expect(logoFile('Mercedes-AMG')).toBe('mercedes-benz.svg')
    expect(logoFile('Citroën')).toBe('citroen.svg')
    expect(logoFile('Škoda')).toBe('skoda.svg')
    expect(logoFile('Toyota Gazoo Racing')).toBe('toyota.svg')
  })
  it('usa la primera palabra si el nombre entero no existe, y nada si no hay logo', () => {
    expect(logoFile('Cupra Leon')).toBe('cupra.png')
    expect(logoFile('Marca Inventada')).toBeUndefined()
  })
})
