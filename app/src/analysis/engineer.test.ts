import { expect, test } from 'vitest'
import { createEngineer } from './engineer'

test('tiempos frente a la mejor vuelta, con las frases de AiMotor', () => {
  const e = createEngineer()
  expect(e.lap(138117)).toBe('Última vuelta 2 minutos, 18 con 1.')
  expect(e.lap(137500)).toBe('Última vuelta 2 minutos, 17 con 5. Es tu mejor vuelta.')
  expect(e.lap(139900)).toBe('Última vuelta 2 minutos, 19 con 9. A 2,4 segundos de tu mejor vuelta.')
})
test('avisa del combustible cuando quedan pocas vueltas', () => {
  const e = createEngineer()
  expect(e.lap(90000, 20)).not.toContain('ombustible')
  expect(e.lap(90000, 15)).toContain('Combustible para 3,0 vueltas.')
  expect(e.lap(90000, 10)).toMatch(/Combustible para 2,0 vueltas: ahorra\. Box dentro de dos vueltas\./)
  expect(e.lap(90000, 5)).toMatch(/Combustible para 1,0 vueltas: ahorra\. Box la próxima vuelta\./)
  expect(e.lap(90000, 30)).not.toContain('ombustible')
})
test('con la primera vuelta medida dice para cuántas tienes', () => {
  const e = createEngineer()
  e.lap(90000, 60)
  expect(e.lap(90000, 55)).toContain('Combustible para 11,0 vueltas.')
})
