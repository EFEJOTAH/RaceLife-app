import { describe, expect, test } from 'vitest'
import { projectTrace } from './trace'

const nums = (d: string) => (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number)
const xs = (d: string) => nums(d).filter((_, i) => i % 2 === 0)
const ys = (d: string) => nums(d).filter((_, i) => i % 2 === 1)
const span = (v: number[]) => Math.max(...v) - Math.min(...v)

describe('projectTrace', () => {
  test('dos puntos a la misma latitud dan una línea horizontal centrada', () => {
    const p = projectTrace([[0, 0], [0, 10]], 100, 60, 10)!
    expect(p.d).toBe('M10.0 30.0 L90.0 30.0')
    expect(p.start).toEqual([10, 30])
  })

  test('el norte queda arriba: más latitud, menor y', () => {
    const p = projectTrace([[0, 0], [1, 0]], 100, 100, 10)!
    const [, y0, , y1] = nums(p.d)
    expect(y0).toBeGreaterThan(y1)
  })

  test('conserva la relación de aspecto', () => {
    // 2° de longitud por 1° de latitud cerca del ecuador: el doble de ancho que de alto
    const p = projectTrace([[0, 0], [0, 2], [1, 2], [1, 0]], 200, 200, 0)!
    expect(span(xs(p.d)) / span(ys(p.d))).toBeCloseTo(2, 1)
  })

  test('corrige la longitud con el coseno de la latitud', () => {
    // a 60° de latitud, 2° de longitud miden casi lo mismo que 1° de latitud
    const p = projectTrace([[60, 0], [60, 2], [61, 2]], 100, 100, 0)!
    expect(span(xs(p.d)) / span(ys(p.d))).toBeCloseTo(1, 1)
  })

  test('todo queda dentro del lienzo menos el margen', () => {
    const pts: Array<[number, number]> = [[45.62, 9.28], [45.63, 9.3], [45.6, 9.31], [45.61, 9.27], [45.62, 9.28]]
    const p = projectTrace(pts, 300, 200, 12)!
    for (const x of xs(p.d)) expect(x).toBeGreaterThanOrEqual(11.95)
    for (const x of xs(p.d)) expect(x).toBeLessThanOrEqual(288.05)
    for (const y of ys(p.d)) expect(y).toBeGreaterThanOrEqual(11.95)
    for (const y of ys(p.d)) expect(y).toBeLessThanOrEqual(188.05)
  })

  test('start es el primer punto proyectado', () => {
    const pts: Array<[number, number]> = [[45.6, 9.3], [45.62, 9.28], [45.61, 9.31]]
    const p = projectTrace(pts, 300, 200)!
    expect(p.start).toEqual(nums(p.d).slice(0, 2))
  })

  test('el path empieza con M y usa L para el resto', () => {
    const p = projectTrace([[0, 0], [1, 1], [2, 0]], 100, 100)!
    expect(p.d).toMatch(/^M[\d.]+ [\d.]+( L[\d.]+ [\d.]+){2}$/)
  })

  test('menos de dos puntos no se puede dibujar', () => {
    expect(projectTrace([], 100, 100)).toBeUndefined()
    expect(projectTrace([[1, 1]], 100, 100)).toBeUndefined()
  })

  test('puntos idénticos no se pueden dibujar', () => {
    expect(projectTrace([[1, 1], [1, 1], [1, 1]], 100, 100)).toBeUndefined()
  })

  test('una línea vertical no da NaN', () => {
    const p = projectTrace([[0, 5], [3, 5]], 100, 100, 10)!
    expect(p.d).not.toContain('NaN')
    expect(span(xs(p.d))).toBe(0)
  })
})
