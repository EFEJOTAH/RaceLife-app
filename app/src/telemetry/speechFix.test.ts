import { expect, test } from 'vitest'
import { closestQuestion, fixSpeech, numbersToDigits } from './speechFix'

test('los números dichos pasan a cifras', () => {
  expect(numbersToDigits('gasolina para veinte vueltas')).toBe('gasolina para 20 vueltas')
  expect(numbersToDigits('curva treinta y cinco')).toBe('curva 35')
  expect(numbersToDigits('veintidós vueltas')).toBe('22 vueltas')
})
test('arregla lo que el dictado suele oír mal', () => {
  expect(fixSpeech('Tengo que frenar antes en la orquilla.')).toBe('tengo que frenar antes en la horquilla')
  expect(fixSpeech('como esta el desgaste de las ruedas de lanteras')).toBe('como esta el desgaste de las ruedas delanteras')
  expect(fixSpeech('Porque me he salido en la curva 5?')).toBe('por que me he salido en la curva 5')
})
test('palabras casi iguales al vocabulario se corrigen', () => {
  expect(fixSpeech('cuanta gasolna me queda')).toBe('cuanta gasolina me queda')
  expect(fixSpeech('que presion tienen los neumaticoss')).toBe('que presion tienen los neumaticos')
})
test('una frase mal oída acaba en la pregunta conocida', () => {
  expect(closestQuestion('cuanto de gasolina me queda ya')).toBe('cuanta gasolina me queda')
  expect(closestQuestion('en que sitio pierdo el tiempo')).toBe('donde pierdo tiempo')
  expect(closestQuestion('cuentame un chiste')).toBeUndefined()
})
