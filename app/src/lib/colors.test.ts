import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_COLORS, getColors, isHex, legible, luminance, setColors } from './colors'

describe('colors', () => {
  it('valida los colores hexadecimales de 6 cifras', () => {
    expect(isHex('#c6f22e')).toBe(true)
    expect(isHex('#FFF')).toBe(false)
    expect(isHex('red')).toBe(false)
    expect(isHex(5)).toBe(false)
  })

  it('aclara un color demasiado oscuro hasta que el texto oscuro se lea encima', () => {
    expect(luminance(legible('#000000'))).toBeGreaterThanOrEqual(0.18)
    expect(legible('#c6f22e')).toBe('#c6f22e')
  })

  afterEach(() => vi.unstubAllGlobals())

  it('sin almacenamiento devuelve los colores de siempre y no lanza', () => {
    expect(getColors()).toEqual(DEFAULT_COLORS)
  })

  it('guarda los colores y vuelve a los de siempre si lo guardado no sirve', () => {
    const store = new Map<string, string>()
    const vars: Record<string, string> = {}
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) })
    vi.stubGlobal('document', { documentElement: { style: { setProperty: (k: string, v: string) => void (vars[k] = v) } } })
    setColors({ main: '#c6f22e', accent: '#ff0000', title: '#000000' })
    expect(getColors()).toEqual({ main: '#c6f22e', accent: '#ff0000', title: '#000000' })
    expect(vars['--pink']).toBe('#ff0000')
    expect(luminance(vars['--slab'])).toBeGreaterThanOrEqual(0.18) // el negro se aclara al aplicarlo
    store.set('instantstats-colors', '{"main":"nope","accent":"#abcdef"}')
    expect(getColors()).toEqual({ ...DEFAULT_COLORS, accent: '#abcdef' })
    store.set('instantstats-colors', 'no es json')
    expect(getColors()).toEqual(DEFAULT_COLORS)
  })
})
