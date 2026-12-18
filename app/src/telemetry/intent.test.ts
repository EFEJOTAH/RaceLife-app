import { expect, test } from 'vitest'
import bank from './intents.json'
import { askFrom } from './intent'
import { localAnswer } from './localAnswer'

const hit = (id: string) => {
  const it = bank.find((i) => i.id === id) as { id: string; ask: string }
  return { id, ask: it.ask, score: 0.9, margin: 0.1 }
}

test('el número que dices entra en la pregunta', () => {
  expect(askFrom(hit('curva'), 'qué tal la curva 6')).toEqual({ ask: 'como voy en la curva 6' })
  expect(askFrom(hit('curva'), 'qué tal la curva')).toEqual({ say: 'Dime el número de la curva.' })
  expect(askFrom(hit('gasolina_plan'), 'cuanta gasolina para 25 vueltas')).toEqual({ ask: 'cuanta gasolina necesito para 25 vueltas' })
  expect(askFrom(hit('gasolina_plan'), 'cuanta gasolina echo')).toEqual({ ask: 'cuanta gasolina necesito' })
  expect(askFrom(hit('fuera'), 'qué hora es')).toHaveProperty('say')
})
test('toda pregunta conocida la sabe contestar el ingeniero con datos (o dice que le falta algo)', () => {
  const f = { laps: [88000, 87000], ref: 87000, rivals: 'r', mistakes: 'm', car: { game: 'x', fuel: 30, rpm: 5000, press: [27, 27, 27, 27], wear: [90, 90, 90, 90], core: [80, 80, 80, 80], brakes: [300, 300, 300, 300], inner: [0, 0, 0, 0], middle: [0, 0, 0, 0], outer: [0, 0, 0, 0], damage: [0, 0, 0, 0, 0], air: 20, road: 30, bias: 0.6, compound: 'Slick' }, now: { kmh: 100, gear: 3 }, sectors: [1, 2, 3], incidents: [{ kind: 'off' as const, lap: 1, text: 'Te has salido.' }], spots: 's', fuelLaps: 10, fuelPlan: () => ({ perLap: 2.5, min: 2.4, max: 2.6 }) as never, corner: () => 'c', spotter: { active: true, left: 0, right: 0 }, deltaMs: 100 }
  const sin = bank.filter((i) => !['fuera', 'curva', 'mejorar', 'frenar_antes'].includes(i.id)).filter((i) => {
    const r = askFrom({ id: i.id, ask: i.ask, score: 1, margin: 1 }, '')
    return 'ask' in r && !localAnswer(r.ask, f)
  })
  expect(sin.map((i) => i.id)).toEqual([])
})
