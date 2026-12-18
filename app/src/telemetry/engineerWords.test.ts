import { expect, test } from 'vitest'
import { gap, lapTime, words } from './engineerWords'

test('huecos y tiempos como los dice AiMotor', () => {
  expect(gap(0.004)).toBe('una centésima')
  expect(gap(0.03)).toBe('tres centésimas')
  expect(gap(0.4)).toBe('cuatro décimas')
  expect(gap(0.1)).toBe('una décima')
  expect(gap(1.24)).toBe('1,2 segundos')
  expect(lapTime(86.235)).toBe('1:26,2')
  expect(lapTime(59.04)).toBe('59,0')
  expect(lapTime(65.04)).toBe('1:05,0')
})
test('informe de vuelta', () => {
  expect(words.lastLap(86.9)).toBe('Última vuelta 1:26,9.')
  expect(words.deltaToBest(0.7)).toBe('A siete décimas de tu mejor vuelta.')
  expect(words.mostLostAt(4, 0.6)).toBe('Donde más pierdes es en la curva 4: seis décimas.')
  expect(words.gapAhead(2.3, undefined, 'closing', 0.4)).toBe('Coche por delante a 2,3 segundos, le recortas cuatro décimas por vuelta.')
  expect(words.gapBehind(1.1, 'Sainz', 'opening', 0.2)).toBe('Sainz por detrás a 1,1 segundos, te alejas dos décimas por vuelta.')
})
test('combustible, neumáticos y pista', () => {
  expect(words.fuel(11.6, false, 4, true)).toBe('Combustible para 11,6 vueltas, faltan 4. Vamos justos, ahorra combustible.')
  expect(words.fuelAlert(2, false, undefined, true)).toBe('Combustible para 2,0 vueltas: ahorra.')
  expect(words.tyreMostWorn('RL', 62, 1.5)).toBe('El neumático trasero izquierdo es el más desgastado, le queda un 62 por ciento, 1,5 por ciento por vuelta.')
  expect(words.tyresColdAlert('FR', 1, true)).toBe('Neumáticos todavía fríos. El neumático delantero derecho está 1 grado por debajo de su temperatura de trabajo. Sube las presiones en la parada.')
  expect(words.tyrePressures({ FL: 27, FR: 27.2, RL: 26, RR: 26.1 }, 'psi')).toBe('Presiones: delanteros 27,0 y 27,2, traseros 26,0 y 26,1 psi.')
  expect(words.trackCondition('damp', 'drying', true, 'inters')).toBe('Pista húmeda, se está secando, llueve. Box para los intermedios.')
  expect(words.boxInLaps(2, 'soft')).toBe('Box dentro de dos vueltas para los blandos.')
  expect(words.stint(8, 86.5, 'consistent', 'losing', 0.15)).toBe('Stint de 8 vueltas, media 1:26,5, regular, pierdes dos décimas por vuelta.')
})
