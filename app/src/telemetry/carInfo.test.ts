import { expect, test } from 'vitest'
import { describeCar, quickAnswer, type CarData } from './carInfo'

const zero = [0, 0, 0, 0]
const empty: CarData = { fuel: 0, rpm: 0, press: zero, wear: zero, core: zero, brakes: zero, inner: zero, middle: zero, outer: zero, damage: [0, 0, 0, 0, 0], air: 0, road: 0, bias: 0 }

test('cuenta ruedas, presiones, frenos y combustible', () => {
  const t = describeCar({ ...empty, fuel: 32.46, core: [82.4, 85, 78, 79], press: [27.1, 27, 26, 26], brakes: [410, 420, 300, 310], damage: [0, 0, 5, 0, 0] }, 7.8)
  expect(t).toContain('delantera izquierda 82 grados')
  expect(t).toContain('Presión de las ruedas')
  expect(t).toContain('trasera derecha 310 grados')
  expect(t).toContain('32.5 litros, para unas 7 vueltas')
  expect(t).toContain('lado izquierdo')
})
test('dice qué coche es y dónde', () => {
  expect(describeCar({ ...empty, game: 'Assetto Corsa EVO', car: 'Porsche 911 GT3 RS', track: 'Brands Hatch Indy' })).toContain('Coche: Porsche 911 GT3 RS.')
})
test('los datos se contestan tal cual, rueda a rueda; los consejos se dejan a la IA', () => {
  const live = { ...empty, fuel: 24.26, core: [57.3, 47.6, 79.1, 65.6], press: [29.66, 28.74, 31.76, 30.46], brakes: [284, 282, 231, 243], road: 30, air: 29.27 }
  expect(quickAnswer('¿Qué temperatura tienen las ruedas?', live)).toBe('Delante, 57 la izquierda y 48 la derecha. Detrás, 79 la izquierda y 66 la derecha, en grados.')
  expect(quickAnswer('Dime las presiones', live)).toContain('29,7 la izquierda')
  expect(quickAnswer('temperatura de frenos', live)).toContain('284 la izquierda')
  expect(quickAnswer('¿Cuánta gasolina me queda?', live)).toBe('Llevas 24,3 litros.')
  expect(quickAnswer('¿Van bien las presiones?', live)).toBeUndefined()
  expect(quickAnswer('¿Qué presión le pongo?', live)).toBeUndefined()
  expect(quickAnswer('Se me calientan las ruedas de atrás', live)).toBeUndefined()
  expect(quickAnswer('¿Cuántos litros necesito para veinte minutos?', live)).toBeUndefined()
  expect(quickAnswer('¿Qué le toco para bajar la temperatura de las ruedas?', live)).toBeUndefined()
  expect(quickAnswer('¿Qué temperatura tienen las ruedas?', empty)).toBeUndefined()
})
test('lo que el juego no rellena no se inventa', () => {
  expect(describeCar(empty)).toMatch(/no está mandando/)
  const t = describeCar({ ...empty, core: [80, 80, 80, 80], press: [NaN, 1e9, 0, 0] })
  expect(t).not.toContain('Presión')
  expect(t).not.toContain('Combustible')
})

test('lectura de ruedas: cruza centro y bordes, y delante con detrás', async () => {
  const { readTyres } = await import('./carInfo')
  const c = { fuel: 20, rpm: 0, press: [], wear: [], core: [90, 90, 70, 70], brakes: [], inner: [95, 95, 80, 80], middle: [100, 90, 80, 80], outer: [85, 90, 78, 78], damage: [], air: 0, road: 0, bias: 0 }
  const text = readTyres(c)!
  expect(text).toContain('delantera izquierda: centro')
  expect(text).toContain('el eje delantero va 20 grados más caliente')
})

test('los daños se dicen por zona con su gravedad, de peor a menos mala', async () => {
  const { damageReport } = await import('./carInfo')
  expect(damageReport([0, 2, 0, 0, 0])).toBe('Sin daños en la carrocería.')
  expect(damageReport([10, 82, 0, 35, 0])).toBe('Daños en la carrocería: detrás severo (82 %), lado derecho moderado (35 %), delante leve (10 %).')
  expect(damageReport([50, 0, 0, 0, 0])).toContain('delante importante (50 %)')
})
