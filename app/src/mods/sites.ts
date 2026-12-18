import type { GameId } from './types'

/** Web de mods que añade el usuario para un juego (se guarda en meta, clave `modSites`). */
export interface ModSite {
  id: string
  gameId: GameId
  name: string
  url: string
}

export const SITES_KEY = 'modSites'

/**
 * Lo que escribe el usuario, normalizado: sin esquema se supone https. Solo http(s), sin usuario ni contraseña
 * y con un dominio de verdad (con punto). Devuelve null si no vale: así nunca se abre un javascript: o similar.
 */
export function cleanSiteUrl(input: string): string | null {
  const text = input.trim()
  if (!text || /\s/.test(text)) return null
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`
  try {
    const u = new URL(withScheme)
    if ((u.protocol !== 'https:' && u.protocol !== 'http:') || u.username || u.password || !u.hostname.includes('.')) return null
    return u.href
  } catch {
    return null
  }
}

/** Nombre a mostrar: el que puso el usuario o, si no puso ninguno, el dominio sin «www.». */
export const siteName = (s: Pick<ModSite, 'name' | 'url'>) => s.name.trim() || new URL(s.url).hostname.replace(/^www\./, '')
