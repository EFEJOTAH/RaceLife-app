import { describe, expect, test } from 'vitest'
import { cropGeometry, MAX_ZOOM, NO_ADJUST } from './crop'

describe('cropGeometry', () => {
  test('sin ajuste, una imagen apaisada se centra y se ve el cuadrado central', () => {
    const g = cropGeometry(400, 200, 168, NO_ADJUST)
    expect(g.scale).toBeCloseTo(0.84, 5) // cubre el marco por el lado corto
    expect(g.size).toBeCloseTo(200, 5)
    expect(g.sx).toBeCloseTo(100, 5)
    expect(g.sy).toBeCloseTo(0, 5)
  })

  test('el zoom reduce lo que se ve y el desplazamiento mueve el cuadrado en sentido contrario', () => {
    const g = cropGeometry(400, 200, 168, { zoom: 2, dx: 0, dy: 0 })
    expect(g.size).toBeCloseTo(100, 5)
    const moved = cropGeometry(400, 200, 168, { zoom: 2, dx: 42, dy: 0 })
    expect(moved.sx).toBeLessThan(g.sx) // arrastrar la imagen a la derecha enseña lo que había a la izquierda
  })

  test('el desplazamiento nunca deja bordes vacíos', () => {
    const g = cropGeometry(400, 200, 168, { zoom: 1, dx: 9999, dy: 9999 })
    expect(g.sx).toBeGreaterThanOrEqual(-1e-9)
    expect(g.sx + g.size).toBeLessThanOrEqual(400 + 1e-9)
    expect(g.sy).toBeCloseTo(0, 5) // en vertical no hay margen con zoom 1
  })

  test('el zoom se limita y los valores raros no dan NaN', () => {
    expect(cropGeometry(300, 300, 168, { zoom: 99, dx: 0, dy: 0 }).zoom).toBe(MAX_ZOOM)
    expect(cropGeometry(300, 300, 168, { zoom: 0.2, dx: 0, dy: 0 }).zoom).toBe(1)
    const g = cropGeometry(300, 300, 168, { zoom: NaN, dx: NaN, dy: NaN })
    expect([g.sx, g.sy, g.size, g.scale].every(Number.isFinite)).toBe(true)
  })
})
