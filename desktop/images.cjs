// Búsqueda y descarga de fotos para los circuitos, desde la app de Windows (aquí no hay las restricciones de CORS del navegador).
//  - search(q): resultados de Google Imágenes, leídos con una ventana oculta de Chromium (Google no deja leer su página con una petición normal):
//    [{ url, thumb, title, source: 'web' }], solo fotografías.
//  - fetchImage(url): descarga una imagen y devuelve sus bytes; solo direcciones públicas y solo si de verdad es una imagen.
// Uso personal: no se guarda nada aquí, la página decide qué foto se queda.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
const MAX_BYTES = 15 * 1024 * 1024
const TIMEOUT_MS = 15_000
const SEARCH_MS = 9_000

/** Solo http(s) a un servidor de internet: nunca al propio equipo ni a la red local. */
function isPublicHttp(raw) {
  let u
  try { u = new URL(raw) } catch { return false }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (!h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.lan')) return false
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) {
    const [a, b] = h.split('.').map(Number)
    if (a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224) return false
  }
  if (h.includes(':') && (h === '::1' || h === '::' || /^f[cd]/.test(h) || h.startsWith('fe80'))) return false
  return true
}

/** Texto escapado dentro del JSON de la página («\u0026», «\"»…) → texto normal. */
const unjson = (s) => { try { return JSON.parse(`"${s}"`) } catch { return s } }

/**
 * Saca los resultados del HTML de Google Imágenes ya pintado. Cada foto trae su dirección original con el alto y el ancho
 * (["https://…/foto.jpg",733,1280]) y, justo después, la página de origen, el título y la miniatura ("2003":[null,id,página,título,…]).
 */
function parseGoogle(html) {
  const out = []
  const seen = new Set()
  // la dirección puede llevar escapes del JSON (=, &, \/): se aceptan y luego se deshacen
  for (const m of html.matchAll(/\["(https?:\/\/(?!(?:encrypted-tbn\d?|www\.gstatic|gstatic)\.)(?:[^"\\]|\\u[0-9a-fA-F]{4}|\\\/)+?)",(\d+),(\d+)\]/g)) {
    const url = unjson(m[1])
    if (Number(m[2]) < 200 || Number(m[3]) < 300 || seen.has(url) || !isPublicHttp(url)) continue // iconos y repetidos fuera
    const tail = html.slice(m.index + m[0].length, m.index + m[0].length + 1600)
    const meta = tail.match(/"2003":\[null,"[^"]*","((?:[^"\\]|\\.)*)","((?:[^"\\]|\\.)*)"(?:,null,\d+,null,"((?:[^"\\]|\\.)*)")?/)
    seen.add(url)
    out.push({ url, thumb: meta?.[3] ? unjson(meta[3]) : undefined, title: meta ? unjson(meta[2]) : undefined, source: 'web' })
  }
  return out
}

/** Una búsqueda en una ventana oculta nueva. */
async function searchOnce(q) {
  const { BrowserWindow } = require('electron')
  const win = new BrowserWindow({ show: false, width: 1280, height: 900, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, partition: 'google-images', backgroundThrottling: false } })
  try {
    win.loadURL(`https://www.google.com/search?q=${encodeURIComponent(q)}&tbm=isch&hl=es&tbs=itp:photo`, { userAgent: UA }).catch(() => undefined) // Google redirige: el aviso de «cancelado» es normal
    const end = Date.now() + SEARCH_MS
    while (Date.now() < end) {
      await new Promise((r) => setTimeout(r, 500))
      if (win.isDestroyed()) return []
      const n = await win.webContents.executeJavaScript(`document.documentElement ? document.documentElement.outerHTML.split('"2003":').length - 1 : 0`).catch(() => 0)
      if (n >= 8) break
    }
    return parseGoogle(await win.webContents.executeJavaScript('document.documentElement.outerHTML')).slice(0, 40)
  } finally {
    if (!win.isDestroyed()) win.destroy()
  }
}

async function search(query) {
  const q = String(query ?? '').trim().slice(0, 200)
  if (!q) return []
  // la primera búsqueda tras abrir la sesión a veces no llega a pintar resultados: se repite una vez
  const first = await searchOnce(q)
  return first.length ? first : searchOnce(q)
}

/** Descarga siguiendo las redirecciones a mano: cada salto también tiene que ser a un servidor público. */
async function fetchPublic(url) {
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  for (let hop = 0; hop < 6; hop++) {
    if (!isPublicHttp(url)) throw new Error('Dirección no permitida.')
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'image/avif,image/webp,image/*,*/*;q=0.8', Referer: `${new URL(url).origin}/` }, redirect: 'manual', signal })
    const next = res.status >= 300 && res.status < 400 && res.headers.get('location')
    if (!next) return res
    url = new URL(next, url).href
  }
  throw new Error('Demasiadas redirecciones.')
}

async function fetchImage(url) {
  const res = await fetchPublic(String(url))
  if (!res.ok) throw new Error(`La imagen respondió ${res.status}.`)
  const mime = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
  if (!/^image\/(jpeg|png|webp|gif|avif)$/.test(mime)) throw new Error('No es una imagen.')
  if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) throw new Error('Imagen demasiado grande.')
  const bytes = new Uint8Array(await res.arrayBuffer())
  if (bytes.length > MAX_BYTES || bytes.length < 2000) throw new Error('Imagen demasiado grande o vacía.')
  return { bytes, mime }
}

module.exports = { search, fetchImage, parseGoogle, isPublicHttp }
