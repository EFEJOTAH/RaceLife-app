import { expect, test } from 'vitest'
import { wheelAnswer } from './wheelAnswer'
import { quickAnswer } from './carInfo'
import { fixSpeech } from './speechFix'

// valores reales leídos de la memoria compartida de Assetto Corsa EVO: no manda desgaste ni temperaturas por banda
const evo = { game: 'Assetto Corsa EVO', fuel: 58.1, rpm: 7476, press: [29.19, 29.82, 32.07, 32.17], wear: [0, 0, 0, 0], core: [52.33, 58.86, 82.36, 83.37], brakes: [521.9, 521, 297.5, 296.6], inner: [0, 0, 0, 0], middle: [0, 0, 0, 0], outer: [0, 0, 0, 0], damage: [0, 0, 0, 0, 0], air: 29.9, road: 30, bias: 0.69 }

test('temperatura del neumático trasero: solo los dos de atrás, con su veredicto', () => {
  const said = 'Detrás: la izquierda 82 y la derecha 83 grados. En su ventana de trabajo, de 70 a 100.'
  expect(wheelAnswer('qué temperatura tienen los neumáticos traseros', evo)).toBe(said)
  expect(wheelAnswer('temperatura del neumático trasero', evo)).toBe(said)
  expect(quickAnswer('dime la temperatura de las gomas de atrás', evo)).toBe(said)
})
test('una rueda concreta, y delante fría', () => {
  expect(wheelAnswer('temperatura del neumático trasero izquierdo', evo)).toBe('Neumático trasera izquierda: 82 grados. En su ventana de trabajo, de 70 a 100.')
  expect(wheelAnswer('qué temperatura tienen las ruedas delanteras', evo)).toBe('Delante: la izquierda 52 y la derecha 59 grados. Fría: por debajo de 70, aún sin agarre completo.')
})
test('presión y frenos por eje', () => {
  expect(wheelAnswer('presión de las ruedas traseras', evo)).toBe('Detrás: la izquierda 32,1 y la derecha 32,2 psi. Alta: la referencia en caliente es de 26 a 28 psi.')
  expect(wheelAnswer('temperatura de los frenos delanteros', evo)).toBe('Delante: la izquierda 522 y la derecha 521 grados.')
})
test('si el juego no manda el dato, lo dice y no se lo inventa', () => {
  expect(wheelAnswer('desgaste de los neumáticos traseros', evo)).toBe('Assetto Corsa EVO no me manda el desgaste de los neumáticos.')
  expect(wheelAnswer('temperatura del neumático trasero', undefined)).toBe('No me llegan datos del coche: el juego está en un menú o cerrado.')
})
test('solo «neumáticos traseros»: resumen de lo que el juego manda, sin lo que falta', () => {
  expect(wheelAnswer('neumáticos traseros', evo)).toBe('Detrás: la izquierda 82 y la derecha 83 grados. En su ventana de trabajo, de 70 a 100. Detrás: la izquierda 32,1 y la derecha 32,2 psi. Alta: la referencia en caliente es de 26 a 28 psi.')
  expect(wheelAnswer(fixSpeech('neumáticos traceros'), evo)).toContain('Detrás: la izquierda 82')
  expect(wheelAnswer('frenos traseros', evo)).toBe('Detrás: la izquierda 298 y la derecha 297 grados.')
})
test('sin posición o con consejo, no es cosa suya', () => {
  expect(wheelAnswer('qué temperatura tienen las ruedas', evo)).toBeUndefined()
  expect(wheelAnswer('por qué se calientan tanto los neumáticos traseros', evo)).toBeUndefined()
})
