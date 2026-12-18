const MAX_TEXT = 6000 // suficiente para la ficha técnica y no pasarse del límite de la IA

type Rec = Record<string, unknown>
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Búsqueda del artículo de Wikipedia con su texto, lista para llamarse desde el navegador (CORS abierto). */
export function wikiSearchUrl(query: string, lang: 'en' | 'es'): string {
  const u = new URL(`https://${lang}.wikipedia.org/w/api.php`)
  const p = u.searchParams
  p.set('action', 'query')
  p.set('generator', 'search')
  p.set('gsrsearch', query)
  p.set('gsrlimit', '1')
  p.set('prop', 'extracts')
  p.set('explaintext', '1')
  p.set('exchars', String(MAX_TEXT))
  p.set('format', 'json')
  p.set('origin', '*')
  return u.toString()
}

/** Título y texto del primer artículo del resultado, o undefined si no hay ninguno con texto. */
export function pickWikiText(json: unknown): { title: string; text: string } | undefined {
  const pages = isRec(json) && isRec(json.query) && isRec(json.query.pages) ? Object.values(json.query.pages) : []
  for (const p of pages) {
    if (!isRec(p) || typeof p.title !== 'string' || typeof p.extract !== 'string') continue
    const text = p.extract.trim()
    if (text) return { title: p.title, text: text.slice(0, MAX_TEXT) }
  }
  return undefined
}

/**
 * Texto de Wikipedia sobre un coche: primero en inglés (más fichas técnicas) y, si no hay, en español.
 * Si algo falla (sin conexión, sin resultados) devuelve undefined en lugar de lanzar.
 */
export async function findCarText(query: string, deps: { fetch?: typeof fetch } = {}): Promise<{ title: string; text: string } | undefined> {
  const send = deps.fetch ?? fetch
  for (const lang of ['en', 'es'] as const) {
    try {
      const res = await send(wikiSearchUrl(query, lang))
      if (!res.ok) continue
      const found = pickWikiText(await res.json())
      if (found) return found
    } catch {
      /* se prueba con el otro idioma */
    }
  }
  return undefined
}
