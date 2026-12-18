import { expect, test } from 'vitest'
import { spoken } from './spoken'

test.each([
  ['Pierdes 0,23 s en la 3.', 'Pierdes 23 centésimas en la 3.'],
  ['Pasas a 101 km/h y frenas 15 m antes.', 'Pasas a 101 kilómetros por hora y frenas 15 metros antes.'],
  ['Delante, 29,7 y 28.7, en psi.', 'Delante, 29 con 7 y 28 con 7, en libras.'],
  ['A 1,4 s de tu mejor vuelta.', 'A 1 con 4 segundos de tu mejor vuelta.'],
  ['Goma a 79 °C y freno al 80 %.', 'Goma a 79 grados y freno al 80 por ciento.'],
])('%s', (from, to) => expect(spoken(from)).toBe(to))

test('las siglas se leen letra a letra', async () => {
  const { spoken } = await import('./spoken')
  expect(spoken('Baja el ABS y el TC.')).toBe('Baja el a be ese y el te ce.')
})
