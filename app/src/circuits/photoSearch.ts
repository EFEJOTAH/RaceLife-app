import { suggestPhotoQueries, type GroqDeps } from '../ai/groq'

export interface PhotoCandidate {
  url: string
  thumb?: string
  title?: string
  /** `game`: imagen oficial sacada de los archivos del propio juego, dentro de la app (la url es relativa). */
  source: 'web' | 'openverse' | 'commons' | 'game'
}

/** Puente de la app de Windows: busca y descarga imágenes sin las restricciones del navegador. */
interface ImageBridge {
  search(query: string): Promise<PhotoCandidate[]>
  fetch(url: string): Promise<{ bytes: Uint8Array; mime: string }>
}
declare global {
  interface Window {
    petrolImages?: ImageBridge
  }
}

type CircuitLike = { name: string; sim?: string; country?: string; kind?: string }

/**
 * Búsquedas por defecto, para cuando no hay IA. Siempre con palabras de carreras (para encontrar el tramo o el circuito en uso y no
 * fotos del pueblo) y nunca con el nombre de un juego: se quieren fotos reales de carreras, no capturas de videojuegos.
 */
export function baseQueries(c: CircuitLike): string[] {
  const stage = c.kind === 'stage' || /rally/i.test(c.sim ?? '')
  const longest = [...c.name.split(/\s+/)].sort((a, b) => b.length - a.length)[0] ?? c.name // «Obersteigen» de «Alsacia Obersteigen»
  const qs = stage
    ? [`${c.name} rally`, `${longest} rally stage`, `${longest} rallye`, `${c.name} WRC`]
    : [`${c.name} circuit racing`, `${c.name} race track`, `${c.name} circuito`]
  return [...new Set(qs.map((q) => q.trim()).filter(Boolean))]
}

// palabras que delatan que la foto es de carreras (y no del lugar a secas), en varios idiomas
const RACING = /\b(rally|rallye|rallies|stage|stages|wrc|erc|circuit|circuito|circuits|track|racetrack|raceway|racing|race|grand prix|gran premio|gp|autodrom\w*|speedway|motorsport|motorsports|hillclimb|tramo|etapa|carrera|pista|rennstrecke|f1|formula)\b/i
// lo que NO se quiere: vídeos y todo lo que sea de un videojuego (capturas, mods, repeticiones)
const BLOCK_TITLE = /(youtube|gameplay|video ?game|videojuego|simulator|simulador|simulaci|assetto|\bacr?\b|ea sports|iracing|forza|gran turismo|\bgt ?7\b|gt sport|beamng|dirt rally|richard burns|rallysimfans|le mans ultimate|rfactor|automobilista|raceroom|project cars|wrc generations|f1 ?2\d\b|\bmod\b|livery|setup|trailer|walkthrough|let'?s play|onboard|screenshot|steam|\bdlc\b|patch notes)/i
const BLOCK_HOST = /(ytimg|youtube|youtu\.be|ggpht|steamstatic|steamcommunity|steampowered|akamaihd|gamespot|gamerant|pcgamer|3djuegos|vandal|twitch|lemansultimate|assettocorsa|rallysimfans|kunos|iracing\.com|forza|gran-turismo|playstation|xbox)/i
// medios y bancos de fotos de carreras: un punto de más
const PHOTO_HOST = /(upload\.wikimedia|staticflickr|flickr|gettyimages|alamy|motorsport\.com|autosport|dirtfish|wrc\.com|formula1\.com|redbull|fiaerc|fia\.com|racefans|speedcafe)/i
// palabras que se repiten en todas las búsquedas y no dicen de qué lugar es la foto
const GENERIC = new Set(['rally', 'rallye', 'rallies', 'stage', 'stages', 'wrc', 'erc', 'circuit', 'circuito', 'circuits', 'racing', 'race', 'track', 'racetrack', 'photo', 'photos', 'grand', 'prix', 'gran', 'premio', 'autodromo', 'speedway', 'motorsport', 'tramo', 'etapa', 'carrera', 'pista', 'course', 'formula', 'hillclimb', 'special'])
const FOLD = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Las palabras que nombran el lugar en el nombre del circuito y en las búsquedas («obersteigen», «alsace»), sin las de carreras. */
export function placeWords(texts: string[]): string[] {
  return [...new Set(texts.flatMap((t) => FOLD(t).split(/[^a-z0-9]+/)).filter((w) => w.length >= 5 && !GENERIC.has(w)))]
}

/**
 * Puntuación de una candidata según su título y su origen. Pasa solo si es una foto de carreras (rally, tramo, circuito, pista…)
 * Y nombra el lugar: una foto de la capilla del pueblo no sirve, ni un rally de otro país. Nunca vídeos ni cosas de videojuegos.
 */
export function relevance(c: PhotoCandidate, place: string[]): number {
  const title = FOLD(c.title ?? '')
  if (!title || BLOCK_HOST.test(c.url) || BLOCK_HOST.test(c.thumb ?? '') || BLOCK_TITLE.test(title) || !RACING.test(title)) return 0
  const named = place.filter((w) => title.includes(w)).length
  if (named === 0) return 0
  return 3 + Math.min(2, named) + (PHOTO_HOST.test(c.url) ? 1 : 0)
}

/** Deja solo las candidatas de carreras en ese lugar, las más relevantes primero (el orden entre iguales se conserva). */
export function rankCandidates(list: PhotoCandidate[], place: string[]): PhotoCandidate[] {
  return list
    .map((c, i) => ({ c, i, s: relevance(c, place) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.c)
}

/** Resultados de Openverse (fotos con licencia abierta, de Flickr, Wikimedia…). Usa su miniatura grande, que sí se puede descargar desde el navegador. */
export function parseOpenverse(json: unknown): PhotoCandidate[] {
  const results = (json as { results?: unknown })?.results
  if (!Array.isArray(results)) return []
  return results.flatMap((r: { id?: unknown; title?: unknown; thumbnail?: unknown; url?: unknown }) =>
    typeof r?.id === 'string' && typeof r.url === 'string'
      ? [{ url: `https://api.openverse.org/v1/images/${r.id}/thumb/`, thumb: typeof r.thumbnail === 'string' ? r.thumbnail : undefined, title: typeof r.title === 'string' ? r.title : undefined, source: 'openverse' as const }]
      : [],
  )
}

/** Resultados de Wikimedia Commons: la imagen a 1280 px de ancho. */
export function parseCommons(json: unknown): PhotoCandidate[] {
  const pages = (json as { query?: { pages?: Record<string, { title?: unknown; imageinfo?: Array<{ thumburl?: unknown; mime?: unknown }> }> } })?.query?.pages
  if (!pages) return []
  return Object.values(pages).flatMap((p) => {
    const info = p?.imageinfo?.[0]
    return typeof info?.thumburl === 'string' && typeof info.mime === 'string' && /^image\/(jpeg|png|webp)$/.test(info.mime)
      ? [{ url: info.thumburl, title: typeof p.title === 'string' ? p.title.replace(/^File:/, '') : undefined, source: 'commons' as const }]
      : []
  })
}

async function getJson(url: string, send: typeof fetch): Promise<unknown> {
  const res = await send(url, { signal: AbortSignal.timeout(12_000) })
  if (!res.ok) throw new Error(`respondió ${res.status}`)
  return res.json()
}

/** Candidatas de todas las fuentes, sin repetir: primero la web (solo en la app de Windows), después Openverse y Commons. Si una fuente falla, se sigue con las demás. */
export async function findCandidates(queries: string[], deps: { fetch?: typeof fetch; bridge?: ImageBridge } = {}): Promise<PhotoCandidate[]> {
  const send = deps.fetch ?? fetch
  const bridge = deps.bridge ?? (typeof window === 'undefined' ? undefined : window.petrolImages)
  const seen = new Set<string>()
  const out: PhotoCandidate[] = []
  const add = (list: PhotoCandidate[]) => {
    for (const c of list) if (!seen.has(c.url)) { seen.add(c.url); out.push(c) }
  }
  for (const q of queries) {
    const e = encodeURIComponent(q)
    const tasks: Array<Promise<PhotoCandidate[]>> = []
    if (bridge) tasks.push(bridge.search(q))
    tasks.push(getJson(`https://api.openverse.org/v1/images/?q=${e}&page_size=12`, send).then(parseOpenverse))
    tasks.push(
      getJson(`https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${e}&gsrnamespace=6&gsrlimit=10&prop=imageinfo&iiprop=url|mime&iiurlwidth=1280&format=json&origin=*`, send).then(parseCommons),
    )
    for (const r of await Promise.allSettled(tasks)) if (r.status === 'fulfilled') add(r.value)
    if (out.length >= 60) break
  }
  return out
}

/** Descarga una candidata y la entrega como archivo de imagen. En la app de Windows pasa por el puente (sin límites de CORS); en el navegador, directamente. */
export async function downloadCandidate(c: PhotoCandidate, deps: { fetch?: typeof fetch; bridge?: ImageBridge } = {}): Promise<File> {
  const bridge = deps.bridge ?? (typeof window === 'undefined' ? undefined : window.petrolImages)
  let bytes: Uint8Array
  let mime: string
  if (c.source === 'game') {
    // un archivo de la propia app: se lee de ella, sin internet ni puente
    const res = await (deps.fetch ?? fetch)(`${import.meta.env.BASE_URL}${c.url}`)
    if (!res.ok) throw new Error(`respondió ${res.status}`)
    mime = res.headers.get('content-type')?.split(';')[0].trim() || 'image/jpeg'
    bytes = new Uint8Array(await res.arrayBuffer())
  } else if (bridge) {
    ;({ bytes, mime } = await bridge.fetch(c.url))
  } else {
    const res = await (deps.fetch ?? fetch)(c.url, { signal: AbortSignal.timeout(15_000) })
    if (!res.ok) throw new Error(`respondió ${res.status}`)
    mime = (res.headers.get('content-type') ?? '').split(';')[0].trim()
    if (!mime.startsWith('image/')) throw new Error('no es una imagen')
    bytes = new Uint8Array(await res.arrayBuffer())
  }
  return new File([bytes as BlobPart], 'circuito.jpg', { type: mime })
}

/** Las búsquedas que se usarán: las de la IA si hay clave y responde; si no, las de siempre. */
export async function photoQueries(c: CircuitLike, ai?: { key: string; model: string }, deps: GroqDeps = {}): Promise<string[]> {
  if (ai) {
    try {
      return [...(await suggestPhotoQueries(c, ai.key, ai.model, deps)), ...baseQueries(c).slice(0, 1)]
    } catch {
      /* sin IA: se busca con el nombre */
    }
  }
  return baseQueries(c)
}
