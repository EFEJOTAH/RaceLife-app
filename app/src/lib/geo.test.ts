import { describe, expect, test } from 'vitest'
import { chainWays, haversineKm, simplifyTrace, traceLengthKm, type LatLon } from './geo'

const key = (p: LatLon) => `${p[0]},${p[1]}`

describe('haversineKm / traceLengthKm', () => {
  test('un grado de longitud en el ecuador mide unos 111,19 km', () => {
    expect(Math.abs(haversineKm([0, 0], [0, 1]) - 111.19)).toBeLessThan(0.5)
  })
  test('un cuadrado de 0,01° de lado mide unos 4,45 km de perímetro', () => {
    const square: LatLon[] = [[0, 0], [0, 0.01], [0.01, 0.01], [0.01, 0], [0, 0]]
    expect(Math.abs(traceLengthKm(square) - 4.448)).toBeLessThan(0.05)
  })
  test('con menos de 2 puntos la longitud es 0', () => {
    expect(traceLengthKm([])).toBe(0)
    expect(traceLengthKm([[1, 1]])).toBe(0)
  })
})

describe('simplifyTrace', () => {
  const circle = (n: number): LatLon[] =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / (n - 1)) * 2 * Math.PI // el último punto cierra el círculo
      return [45 + 0.01 * Math.sin(a), 9 + 0.014 * Math.cos(a)] as LatLon
    })

  test('1000 puntos a un máximo de 100: ≤ 100, mismos extremos y longitud casi igual', () => {
    const pts = circle(1000)
    const out = simplifyTrace(pts, 100)
    expect(out.length).toBeLessThanOrEqual(100)
    expect(out.length).toBeGreaterThan(20)
    expect(out[0]).toEqual(pts[0])
    expect(out[out.length - 1]).toEqual(pts[pts.length - 1])
    const diff = Math.abs(traceLengthKm(out) - traceLengthKm(pts)) / traceLengthKm(pts)
    expect(diff).toBeLessThan(0.02)
  })
  test('los puntos que ya caben se devuelven iguales y en una copia', () => {
    const pts = circle(50)
    const out = simplifyTrace(pts, 100)
    expect(out).toEqual(pts)
    expect(out).not.toBe(pts)
  })
  test('con un máximo de 2 quedan el primero y el último', () => {
    const pts = circle(300)
    expect(simplifyTrace(pts, 2)).toEqual([pts[0], pts[pts.length - 1]])
  })
  test('todos los puntos del resultado estaban en la entrada', () => {
    const pts = circle(500)
    const input = new Set(pts.map(key))
    for (const p of simplifyTrace(pts, 60)) expect(input.has(key(p))).toBe(true)
  })
})

describe('chainWays', () => {
  test('entrada vacía o con tramos de un solo punto', () => {
    expect(chainWays([])).toEqual({ points: [], closed: false })
    expect(chainWays([[[1, 1]]])).toEqual({ points: [], closed: false })
  })

  test('dos tramos que se tocan por el extremo se unen sin repetir el punto común', () => {
    const r = chainWays([[[0, 0], [0, 1]], [[0, 1], [0, 2]]])
    expect(r.points).toEqual([[0, 0], [0, 1], [0, 2]])
    expect(r.closed).toBe(false)
  })

  test('un tramo guardado al revés se invierte', () => {
    const r = chainWays([[[0, 0], [0, 1]], [[0, 2], [0, 1]]])
    expect(r.points).toEqual([[0, 0], [0, 1], [0, 2]])
  })

  test('un tramo se puede añadir por el principio', () => {
    const r = chainWays([[[0, 1], [0, 3]], [[0, 0], [0, 1]]])
    expect(r.points).toEqual([[0, 0], [0, 1], [0, 3]])
  })

  test('un bucle de dos tramos queda cerrado y un ramal corto en su extremo no entra', () => {
    const w1: LatLon[] = [[0, 0], [0, 2], [2, 2]]
    const w2: LatLon[] = [[2, 2], [2, 0], [0, 0]]
    const spur: LatLon[] = [[2, 2], [3, 3]]
    const r = chainWays([spur, w1, w2])
    expect(r.closed).toBe(true)
    const used = new Set(r.points.map(key))
    expect(used.has('3,3')).toBe(false)
    expect(used.size).toBe(4) // los 4 vértices distintos del bucle (el primero se repite al cerrar)
  })

  test('dos bucles separados: gana el más largo', () => {
    const small: LatLon[] = [[10, 10], [10, 10.1], [10.1, 10.1], [10, 10]]
    const bigA: LatLon[] = [[0, 0], [0, 2], [2, 2]]
    const bigB: LatLon[] = [[2, 2], [2, 0], [0, 0]]
    const r = chainWays([small, bigA, bigB])
    expect(r.closed).toBe(true)
    expect(r.points.every((p) => p[0] < 5)).toBe(true)
  })

  test('el más largo puede estar hecho de tramos que individualmente son más cortos que un tramo ajeno', () => {
    const lone: LatLon[] = [[10, 10], [10, 13]] // 3° de un solo tramo
    const a: LatLon[] = [[0, 0], [0, 2]]
    const b: LatLon[] = [[0, 2], [0, 4]]
    const c: LatLon[] = [[0, 4], [0, 6]] // cadena de 6° en tres tramos
    const r = chainWays([lone, a, b, c])
    expect(r.points).toEqual([[0, 0], [0, 2], [0, 4], [0, 6]])
  })

  test('un hueco entre tramos no se rellena: el resultado solo trae puntos de la entrada', () => {
    const a: LatLon[] = [[0, 0], [0, 1]]
    const b: LatLon[] = [[0, 1.5], [0, 2.5]]
    const r = chainWays([a, b])
    expect(r.closed).toBe(false)
    const input = new Set([...a, ...b].map(key))
    expect(r.points.every((p) => input.has(key(p)))).toBe(true)
    expect(r.points).toEqual(a) // empatan en longitud: gana el primero, sin unirlos
  })

  test('1000 tramos de una carretera larga se unen deprisa (antes tardaba minutos)', () => {
    const ways: LatLon[][] = Array.from({ length: 1000 }, (_, i) =>
      Array.from({ length: 11 }, (_, j) => [0, (i * 10 + j) * 0.001] as LatLon), // mismo cálculo en el extremo compartido: coincide exacto
    )
    const t0 = performance.now()
    const r = chainWays(ways)
    expect(performance.now() - t0).toBeLessThan(2000)
    expect(r.closed).toBe(false)
    expect(r.points).toHaveLength(1000 * 10 + 1) // los extremos compartidos no se repiten
  })
})
