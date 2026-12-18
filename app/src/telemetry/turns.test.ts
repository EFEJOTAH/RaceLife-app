import { expect, test } from 'vitest'
import { createTurns } from './turns'

function setup() {
  const said: string[] = []
  let end = () => {}
  let t = 0
  const turns = createTurns((text, done) => {
    said.push(text)
    end = done
  }, () => undefined, () => t)
  return { said, turns, finish: () => end(), wait: (ms: number) => void (t += ms) }
}

test('el ingeniero espera a que acabe el coach', () => {
  const { said, turns, finish } = setup()
  turns.say('frena antes', 'coach')
  turns.say('2 minutos 18', 'engineer')
  expect(said).toEqual(['frena antes'])
  finish()
  expect(said).toEqual(['frena antes', '2 minutos 18'])
})
test('nadie corta una frase a medias: el consejo que pilla a otro hablando se tira', () => {
  const { said, turns, finish } = setup()
  turns.say('2 minutos 18', 'engineer')
  turns.say('frena antes', 'coach')
  finish()
  turns.say('frena en 100', 'coach')
  turns.say('abre gas', 'coach')
  expect(said).toEqual(['2 minutos 18', 'frena en 100'])
})
test('la radio sí corta, y lo del ingeniero se repite después', () => {
  const { said, turns, finish } = setup()
  turns.say('2 minutos 18', 'engineer')
  turns.say('llevas 24 litros', 'radio')
  finish()
  expect(said).toEqual(['2 minutos 18', 'llevas 24 litros', '2 minutos 18'])
})
test('si un audio no avisa de que acabó, no se queda mudo', () => {
  const { said, turns, wait } = setup()
  turns.say('frena antes', 'coach')
  wait(31_000)
  turns.say('abre gas', 'coach')
  expect(said).toEqual(['frena antes', 'abre gas'])
})
test('el coach no corta a la radio, y su aviso se tira', () => {
  const { said, turns, finish } = setup()
  turns.say('te quedan 3 vueltas', 'radio')
  turns.say('frena antes', 'coach')
  finish()
  expect(said).toEqual(['te quedan 3 vueltas'])
})
test('con el micrófono abierto no habla nadie', () => {
  const { said, turns } = setup()
  turns.mic(true)
  turns.say('frena antes', 'coach')
  turns.say('2 minutos 18', 'engineer')
  expect(said).toEqual([])
  turns.mic(false)
  expect(said).toEqual(['2 minutos 18'])
})
test('lo que espera demasiado ya no se dice', () => {
  const { said, turns, finish, wait } = setup()
  turns.say('respuesta larga', 'radio')
  turns.say('2 minutos 18', 'engineer')
  wait(9000)
  finish()
  expect(said).toEqual(['respuesta larga'])
})

test('un aviso urgente corta lo que se esté diciendo, menos la radio', () => {
  const said: string[] = []
  let stopped = 0
  const t = createTurns((text) => said.push(text), () => stopped++)
  t.say('Curva cuatro, frena.', 'coach')
  t.say('Trompo.', 'alert')
  expect(said).toEqual(['Curva cuatro, frena.', 'Trompo.'])
  expect(stopped).toBe(1)
  t.say('Dime.', 'radio')
  t.say('Choque.', 'alert')
  expect(said).toEqual(['Curva cuatro, frena.', 'Trompo.', 'Dime.'])
})
