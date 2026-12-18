import { describe, expect, test } from 'vitest'
import { fitWithin, resizePhoto } from './image'

describe('fitWithin', () => {
  test('reduce una foto apaisada a 1280 de ancho', () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1280, height: 960 })
  })
  test('reduce una foto vertical a 1280 de alto', () => {
    expect(fitWithin(3000, 4000)).toEqual({ width: 960, height: 1280 })
  })
  test('nunca amplía una foto pequeña', () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 })
  })
  test('redondea a píxeles enteros y no baja de 1', () => {
    expect(fitWithin(5000, 7)).toEqual({ width: 1280, height: 2 })
    expect(fitWithin(100000, 10)).toEqual({ width: 1280, height: 1 })
  })
})

describe('resizePhoto', () => {
  test('rechaza un archivo que no es una imagen', async () => {
    const file = new File(['hola'], 'nota.txt', { type: 'text/plain' })
    await expect(resizePhoto(file)).rejects.toThrow('El archivo no es una imagen')
  })
})
