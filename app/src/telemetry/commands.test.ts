import { expect, test } from 'vitest'
import { parseCommand } from './commands'

test.each([
  ['Entréname la curva 5.', { kind: 'only', n: 5 }],
  ['Solo la curva doce', { kind: 'only', n: 12 }],
  ['En la curva tres, mi referencia es el cartel de 100.', { kind: 'note', n: 3, text: 'el cartel de 100' }],
  ['En la curva 7 mi referencia es el árbol', { kind: 'note', n: 7, text: 'el árbol' }],
  ['Vuelta guiada', { kind: 'guided' }],
  ['Todas las curvas.', { kind: 'all' }],
  ['¿Cómo voy en la curva 5?', undefined],
  ['¿Qué tal la vuelta guiada de antes?', undefined],
])('%s', (heard, expected) => {
  expect(parseCommand(heard)).toEqual(expected)
})
