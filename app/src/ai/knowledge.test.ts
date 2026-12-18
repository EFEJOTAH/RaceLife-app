import { expect, test } from 'vitest'
import { knowledgeFor } from './knowledge'

test('solo viaja lo que viene a cuento de la pregunta', () => {
  expect(knowledgeFor('¿Cómo hago la horquilla?')).toContain('TÉCNICA POR TIPO DE CURVA')
  expect(knowledgeFor('¿Cómo hago la horquilla?')).not.toContain('ESTRATEGIA DE CARRERA')
  expect(knowledgeFor('¿Cuándo hago el undercut?')).toContain('Undercut')
  expect(knowledgeFor('hola')).toBe('')
})

test('el circuito sale de lo que lleva el coche aunque no lo nombre', () => {
  expect(knowledgeFor('cómo hago la tres', 'Brands Hatch Indy, Porsche 911')).toContain('Paddock Hill')
  expect(knowledgeFor('dime algo de Spa')).toContain('Eau Rouge')
})

test('respeta el tope de texto', () => {
  const t = knowledgeFor('subviraje, la telemetría, la curva, mejorar, el reglaje, neumáticos y la estrategia', '', 3000)
  expect(t.length).toBeLessThan(5500)
})

test('las preguntas sobre trompos y bloqueos traen la explicación', () => {
  expect(knowledgeFor('¿por qué trompeé en la curva 3?')).toContain('TROMPOS, BLOQUEOS Y CHOQUES')
  expect(knowledgeFor('bloqueo las ruedas al frenar')).toContain('Bloqueo de ruedas')
})

test('el debrief y los rivales salen cuando se pregunta por errores o por los de delante', async () => {
  const { knowledgeFor } = await import('./knowledge')
  expect(knowledgeFor('qué hago mal y qué debo mejorar')).toContain('CÓMO HACE EL DEBRIEF')
  expect(knowledgeFor('a cuánto está el de delante y se acerca')).toContain('RIVALES Y HUECOS')
})

test('lookup contesta con las frases del conocimiento que comparten palabras con la pregunta', async () => {
  const { lookup } = await import('./knowledge')
  const r = lookup('qué es el subviraje y cómo se arregla')
  expect(r).toBeTruthy()
  expect(r!.length).toBeLessThanOrEqual(480)
  expect(lookup('quién ganó el mundial de 1998')).toBeUndefined()
})
