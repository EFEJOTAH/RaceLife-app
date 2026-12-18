const API = 'https://commons.wikimedia.org/w/api.php'
const MIN_WIDTH = 600 // de la imagen original: por debajo suelen ser recortes o iconos
// logotipos, interiores, mecánica y dibujos no sirven como foto del coche
const SKIP_TITLE = /logo|emblem|badge|interior|engine|dashboard|cockpit|wheel|diagram|map|poster|sketch|drawing|cutaway|crash|wreck/i
const FREE_LICENSE = /^(cc0|public domain|pd\b|cc by(-sa)? \d)/i

export interface CommonsImage {
  title: string
  thumbUrl: string
  /** «Autor · licencia · Wikimedia Commons»: la atribución que piden las licencias libres. */
  credit: string
}

/** Búsqueda de archivos de Wikimedia Commons con su miniatura de 480 px, lista para llamarse desde el navegador. */
export function commonsSearchUrl(query: string): string {
  const u = new URL(API)
  const p = u.searchParams
  p.set('action', 'query')
  p.set('generator', 'search')
  p.set('gsrsearch', query)
  p.set('gsrnamespace', '6')
  p.set('gsrlimit', '12')
  p.set('prop', 'imageinfo')
  p.set('iiprop', 'url|mime|size|extmetadata')
  p.set('iiurlwidth', '480')
  p.set('format', 'json')
  p.set('origin', '*')
  return u.toString()
}

type Rec = Record<string, unknown>
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)
const meta = (info: Rec, key: string): string => {
  const m = isRec(info.extmetadata) ? info.extmetadata[key] : undefined
  return isRec(m) && typeof m.value === 'string' ? m.value : ''
}
const stripHtml = (s: string) => s.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()

/** Primera foto válida del resultado: de licencia libre, JPG/PNG/WebP, grande y con miniatura de Wikimedia. */
export function pickCommonsImage(json: unknown): CommonsImage | undefined {
  const pages = isRec(json) && isRec(json.query) && isRec(json.query.pages) ? Object.values(json.query.pages) : []
  const sorted = pages.filter(isRec).sort((a, b) => Number(a.index ?? 0) - Number(b.index ?? 0))
  for (const p of sorted) {
    const info = Array.isArray(p.imageinfo) && isRec(p.imageinfo[0]) ? p.imageinfo[0] : undefined
    const title = typeof p.title === 'string' ? p.title : ''
    if (!info || !title || SKIP_TITLE.test(title)) continue
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(String(info.mime))) continue
    if (!(typeof info.width === 'number' && info.width >= MIN_WIDTH)) continue
    const thumb = info.thumburl
    if (typeof thumb !== 'string' || !/^https:\/\/(thumb|upload)\.wikimedia\.org\//.test(thumb)) continue
    const license = stripHtml(meta(info, 'LicenseShortName'))
    if (!FREE_LICENSE.test(license)) continue
    const artist = stripHtml(meta(info, 'Artist')) || 'Autor desconocido'
    return { title, thumbUrl: thumb, credit: `${artist} · ${license} · Wikimedia Commons` }
  }
  return undefined
}

/**
 * Busca una foto libre del coche y descarga su miniatura. Dos peticiones como mucho; si algo falla (sin conexión,
 * sin resultados, respuesta que no es imagen) devuelve undefined en lugar de lanzar.
 */
export async function findCarImage(
  query: string,
  deps: { fetch?: typeof fetch } = {},
): Promise<{ blob: Blob; credit: string } | undefined> {
  const send = deps.fetch ?? fetch
  try {
    const res = await send(commonsSearchUrl(query))
    if (!res.ok) return undefined
    const image = pickCommonsImage(await res.json())
    if (!image) return undefined
    const img = await send(image.thumbUrl)
    if (!img.ok || !(img.headers.get('content-type') ?? '').startsWith('image/')) return undefined
    return { blob: await img.blob(), credit: image.credit }
  } catch {
    return undefined
  }
}
