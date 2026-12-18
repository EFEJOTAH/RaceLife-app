/** Colores de la app que se pueden ajustar al gusto; se guardan en este dispositivo y se aplican como variables CSS. */
export const COLOR_FIELDS = [
  { id: 'main', label: 'Principal', hint: 'Botones, líneas y resaltes', cssVar: '--lime', fallback: '#c6f22e' },
  { id: 'accent', label: 'Acento', hint: 'Etiquetas y detalles', cssVar: '--pink', fallback: '#ff2fb3' },
  { id: 'title', label: 'Títulos', hint: 'La placa de cada título', cssVar: '--slab', fallback: '#e4ff2b' },
] as const

export type ColorId = (typeof COLOR_FIELDS)[number]['id']
export type Colors = Record<ColorId, string>

export const DEFAULT_COLORS: Colors = { main: '#c6f22e', accent: '#ff2fb3', title: '#e4ff2b' }
const KEY = 'instantstats-colors'

export const isHex = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

/** Luminancia relativa (0 negro, 1 blanco). */
export function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((c) => {
    const v = c / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

// con 0.18 el texto casi negro (#17181a) llega a un contraste de 4.5:1 sobre el color
const MIN_LUMINANCE = 0.18

/** El texto que va encima de estos colores es oscuro: si el elegido es demasiado oscuro se aclara hasta que se lea. */
export function legible(hex: string): string {
  let color = hex.toLowerCase()
  for (let i = 0; i < 12 && luminance(color) < MIN_LUMINANCE; i++) {
    color = '#' + channels(color).map((c) => Math.round(c + (255 - c) * 0.12).toString(16).padStart(2, '0')).join('')
  }
  return color
}

/** Los colores guardados; los que falten o no sean válidos vuelven al de siempre. El almacenamiento puede fallar (modo privado). */
export function getColors(): Colors {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>
    return Object.fromEntries(COLOR_FIELDS.map((f) => [f.id, isHex(saved[f.id]) ? saved[f.id] : DEFAULT_COLORS[f.id]])) as Colors
  } catch {
    return { ...DEFAULT_COLORS }
  }
}

export function applyColors(colors: Colors): void {
  for (const f of COLOR_FIELDS) document.documentElement.style.setProperty(f.cssVar, legible(colors[f.id]))
}

export function setColors(colors: Colors): void {
  applyColors(colors)
  try {
    localStorage.setItem(KEY, JSON.stringify(colors))
  } catch {
    /* sin almacenamiento: se aplica solo en esta sesión */
  }
}
