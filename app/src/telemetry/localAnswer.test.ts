import { expect, test } from 'vitest'
import { HELP, localAnswer, type Facts } from './localAnswer'

const car = { game: 'Assetto Corsa EVO', car: 'Audi R8', compound: 'Slick (S)', fuel: 31.4, rpm: 5000, press: [27, 27.2, 26, 26.1], wear: [92, 90, 84, 88], core: [80, 80, 90, 90], brakes: [300, 300, 200, 200], inner: [90, 90, 95, 95], middle: [88, 88, 93, 93], outer: [84, 84, 90, 90], damage: [0, 0, 0, 0, 0], air: 20, road: 48, bias: 0.58 }
const f: Facts = {
  laps: [88335, 86235, 86900], ref: 86235, deltaMs: 400, rivals: 'Rivales: el primero a 2,3 s.', mistakes: 'Curva 4, pierdes 0,6 segundos.', car, fuelLaps: 11.6, now: { kmh: 187.4, gear: 4 },
  sectors: [28100, 30200, null],
  incidents: [{ kind: 'spin', lap: 3, text: 'trompo por gas de golpe en la salida.' }, { kind: 'lock', lap: 4, text: 'bloqueo delantero.' }],
  corner: (n) => (n === 4 ? 'Curva 4: pierdes 0,60 segundos.' : undefined),
  knowledge: (q) => (/subviraje/.test(q) ? 'El subviraje es cuando las delanteras patinan.' : undefined),
}

test('tiempos de vuelta', () => {
  expect(localAnswer('¿Cuál fue mi última vuelta?', f)).toBe('Última vuelta 1:26,9. A siete décimas de tu mejor vuelta.')
  expect(localAnswer('dime mi mejor vuelta', f)).toBe('Tu mejor vuelta es 1:26,2.')
  expect(localAnswer('cuántas vueltas llevo', f)).toBe('Llevas 3 vueltas en esta sesión.')
  expect(localAnswer('cómo voy respecto a la referencia', f)).toContain('0,4 segundos por encima de la referencia')
  expect(localAnswer('cuáles son mis sectores', f)).toBe('Tu última vuelta: sector 1, 0:28.100; sector 2, 0:30.200.')
  expect(localAnswer('mi última vuelta', { ...f, laps: [] })).toBe('Todavía no hay ninguna vuelta en esta sesión.')
})
test('rivales, errores y curvas', () => {
  expect(localAnswer('¿a cuánto está el de delante?', f)).toBe(f.rivals)
  expect(localAnswer('hago mal en esta vuelta', f)).toBe(f.mistakes) // el dictado se come el «qué»
  expect(localAnswer('en qué estoy perdiendo', f)).toBe(f.mistakes)
  expect(localAnswer('por qué pierdo tanto', f)).toBe(f.mistakes)
  expect(localAnswer('cómo voy en la curva 4', f)).toBe('Curva 4: pierdes 0,60 segundos.')
  expect(localAnswer('cómo voy en la curva 9', f)).toContain('No tengo datos de la curva 9')
})
test('coche: compuesto, gasolina, desgaste, ruedas, presiones, daños y reparto', () => {
  expect(localAnswer('compuesto llevó', f)).toBe('Llevas Slick (S).')
  expect(localAnswer('para cuántas vueltas me llega la gasolina', f)).toBe('Te quedan 31,4 litros, para unas 11 vueltas con tu consumo.')
  expect(localAnswer('cuánta gasolina me queda', f)).toBe('Llevas 31,4 litros.')
  expect(localAnswer('cuántas vueltas de gasolina me quedan', { ...f, fuelLaps: undefined })).toContain('Aún no he medido tu consumo')
  expect(localAnswer('cómo está el desgaste de las ruedas', f)).toMatch(/trasera izquierda 84.*El neumático trasero izquierdo es el más desgastado, le queda un 84 por ciento\./)
  expect(localAnswer('qué presión tienen las ruedas', f)).toBe('Presiones: delanteros 27,0 y 27,2, traseros 26,0 y 26,1 psi.')
  expect(localAnswer('qué temperatura tienen los frenos', f)).toBe('Frenos: delanteros 300 y 300, traseros 200 y 200 grados.')
  expect(localAnswer('tengo daños', f)).toBe('Sin daños en la carrocería.')
  expect(localAnswer('cuál es el reparto de frenada', f)).toBe('El reparto de frenada está en un 58 % delante.')
  expect(localAnswer('qué compuesto llevo', { ...f, car: undefined })).toContain('No me llegan datos del coche')
})
test('clima, velocidad e incidentes', () => {
  expect(localAnswer('cómo está el clima', f)).toMatch(/Pista a 48 grados, aire 20\..*sobrecalentamiento.*no me da previsión/)
  expect(localAnswer('a qué velocidad voy', f)).toBe('Vas a 187 kilómetros por hora, en 4ª, a 5000 revoluciones.')
  expect(localAnswer('cuántos trompos llevo', f)).toBe('1 trompos en esta sesión.')
  expect(localAnswer('por qué trompeé', f)).toBe('Vuelta 3: trompo por gas de golpe en la salida.')
})
test('lo general va al conocimiento y lo que no hay, a la ayuda', () => {
  expect(localAnswer('qué es el subviraje', f)).toBe('El subviraje es cuando las delanteras patinan.')
  expect(localAnswer('quién ganó el mundial', f) ?? HELP).toBe(HELP)
})
test('«delante» y «detrás» de las ruedas no son rivales', () => {
  expect(localAnswer('qué presión tienen las ruedas de delante', f)).toBe('Delante: la izquierda 27,0 y la derecha 27,2 psi. En su ventana.')
  expect(localAnswer('quién va delante', f)).toBe(f.rivals)
})

test('charla de radio: copiar, acusar recibo y boxes', () => {
  expect(localAnswer('radio check', f)).toBe('Te copio, alto y claro.')
  expect(localAnswer('¿me copias?', f)).toBe('Te copio, alto y claro.')
  expect(localAnswer('entendido', f)).toBe('Recibido.')
  expect(localAnswer('entro a boxes ahora', f)).toBe('Recibido, entras a boxes. Llevas 31,4 litros. Neumáticos entre 80 y 90 grados.')
})
test('¿puedo apretar ya? según la ventana de los neumáticos', () => {
  const car = (core: number[]) => ({ ...f, car: { ...f.car!, core } })
  expect(localAnswer('puedo apretar ya', car([85, 86, 84, 85]))).toMatch(/^Sí, puedes tirar.*Delante izquierda 85, delante derecha 86, detrás izquierda 84, detrás derecha 85 grados/)
  expect(localAnswer('ya puedo tirar', car([55, 86, 84, 85]))).toMatch(/^No, no puedes tirar todavía: las ruedas están demasiado frías, caliéntalas un poco más\. Delante izquierda 55, delante derecha 86/)
  expect(localAnswer('puedo ir más rápido ya', car([85, 86, 84, 112]))).toMatch(/^No, no aprietes más.*detrás derecha 112/)
})
test('¿están calientes? solo sí o no, y la temperatura si la pides', () => {
  const car = (core: number[]) => ({ ...f, car: { ...f.car!, core } })
  expect(localAnswer('están calientes las ruedas', car([85, 86, 84, 85]))).toBe('Sí.')
  expect(localAnswer('están calientes las ruedas', car([55, 86, 84, 85]))).toBe('No. Eje delantero: le faltan 15 grados. Eje trasero: ya está. La temperatura óptima empieza en 70.')
  expect(localAnswer('están calientes las ruedas', car([85, 86, 84, 120]))).toBe('Sí.')
  expect(localAnswer('dime la temperatura de las ruedas', car([85, 86, 84, 85]))).toMatch(/delante 85 y 86, detrás 84 y 85 grados/)
})
test('en qué vuelta entrar a boxes', () => {
  expect(localAnswer('en qué vuelta tengo que entrar a boxes', { ...f, fuelLaps: 7.8, lapsDone: 3 })).toMatch(/entra a boxes al acabar la vuelta 10\./)
})
test('qué significa el lenguaje de radio, sin inventar', () => {
  const k = (q: string) => import('../ai/knowledge').then((m) => m.lookup(q))
  return Promise.all([k('qué significa box box'), k('qué es lift and coast')]).then(([a, b]) => {
    expect(a).toMatch(/entrar a boxes/)
    expect(b).toMatch(/soltar el gas antes/)
  })
})
test('consumo y gasolina hasta meta', async () => {
  const { createFuel } = await import('../analysis/fuel')
  const m = createFuel()
  for (const l of [50, 47, 44, 41]) { m.frame(l); m.lap() }
  const g: Facts = { ...f, fuelPlan: (n) => m.snapshot({ lapsToFinish: n, tank: 50 }) }
  expect(localAnswer('cuánto consumo por vuelta', g)).toContain('Consumes 3,0 litros por vuelta')
  expect(localAnswer('cuánta gasolina necesito para 20 vueltas', g)).toMatch(/necesitas 63,0 litros.*te faltan 9,0.*2,0 litros por vuelta, un 35 % menos/)
  expect(localAnswer('cuánta gasolina necesito para 5 vueltas', g)).toContain('te llega con lo que llevas')
  expect(localAnswer('cuánta gasolina echo', { ...g, fuelPlan: () => createFuel().snapshot() })).toContain('Aún no he medido tu consumo')
})

test('coches al lado según el spotter', () => {
  expect(localAnswer('hay alguien a mi lado', { ...f, spotter: { active: false, left: 0, right: 0 } })).toContain('más de 36 kilómetros por hora')
  expect(localAnswer('hay alguien a mi lado', { ...f, spotter: { active: true, left: 1, right: 0, aheadM: 12, behindM: 30 } })).toBe('Hay un coche a tu izquierda. El de delante está a 12 metros. El de detrás, a 30 metros.')
  expect(localAnswer('hay un coche a la derecha', { ...f, spotter: { active: true, left: 0, right: 0 } })).toBe('Todo libre a tu lado.')
})
