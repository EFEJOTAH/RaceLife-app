// Fotos de satélite: una sola caché en memoria para el plano y el 3D, con cola de descarga y el dibujo del plano en canvas.
import { tilesFor, type Georef, type Tile } from '../../analysis/georef'

/** Ventana del plano en metros: centro, lado del cuadrado que se ve entero y giro en radianes (horario) sobre el centro. */
export interface View { cx: number; cz: number; span: number; turn?: number }
type Ref = Pick<Georef, 'lat0' | 'lon0'>

const photos = new Map<string, HTMLImageElement>()
const queue: string[] = []
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((l) => l())
let inFlight = 0

function pump(): void {
  while (inFlight < 24 && queue.length) {
    const url = queue.shift()!
    if (photos.has(url)) continue
    const img = new Image()
    img.crossOrigin = 'anonymous' // igual que la pide el 3D: así es la misma descarga
    const finish = (ok: boolean) => {
      if (!ok) photos.delete(url) // sin internet o sin foto ahí: se volverá a intentar
      inFlight--
      changed()
      pump()
    }
    img.onload = () => finish(true)
    img.onerror = () => finish(false)
    inFlight++
    img.decoding = 'async'
    img.src = url
    photos.set(url, img)
  }
}

/** Pide las fotos; con `first` pasan delante de las que esperan (lo que se está mirando manda). */
export function preload(urls: string[], first = false): void {
  const fresh = urls.filter((u) => !photos.has(u))
  if (!fresh.length) return
  if (photos.size > 3000) for (const k of [...photos.keys()].slice(0, 600)) photos.delete(k)
  const wanted = new Set(fresh)
  const rest = queue.filter((u) => !wanted.has(u)).slice(0, 600)
  queue.length = 0
  queue.push(...(first ? [...fresh, ...rest] : [...rest, ...fresh]))
  pump()
}

/** La foto, si ya ha llegado (la usa el suelo del 3D). */
export function photo(url: string): HTMLImageElement | undefined {
  const img = photos.get(url)
  return img?.complete && img.naturalWidth ? img : undefined
}

/** Avisa cada vez que llega (o falla) una foto. */
export function onTiles(l: () => void): () => void {
  listeners.add(l)
  return () => void listeners.delete(l)
}

const EARTH_M = 40075016.686
/** El detalle de foto que casa con la pantalla: `pxPerM` son píxeles reales por metro. Esri llega a 19. */
export function zoomFor(lat: number, pxPerM: number): number {
  const z = Math.round(Math.log2((EARTH_M * Math.cos((lat * Math.PI) / 180) * pxPerM) / 256) + 0.2)
  return Math.min(19, Math.max(12, z))
}

const covering = (g: Ref, v: View, halfW: number, halfH: number, zoom: number): Tile[] =>
  tilesFor(g, v.cx - halfW, v.cx + halfW, v.cz - halfH, v.cz + halfH, 400, zoom)

/**
 * Pinta lo que se ve: primero una capa gruesa (llega enseguida y tapa huecos) y encima las de más detalle según van llegando.
 * El lienzo cubre `w`×`h` píxeles CSS con la misma escala que el SVG de encima (cuadrado `span` centrado y entero).
 */
export function drawSatellite(ctx: CanvasRenderingContext2D, g: Ref, v: View, w: number, h: number, dpr: number): void {
  const scale = Math.min(w, h) / v.span // px CSS por metro
  // girado, las esquinas enseñan terreno de más allá del rectángulo: se pide hasta la diagonal
  const corner = Math.hypot(w, h) / 2 / scale
  const halfW = v.turn ? corner : w / 2 / scale, halfH = v.turn ? corner : h / 2 / scale
  const zoom = zoomFor(g.lat0, scale * dpr)
  const layers = [Math.max(12, zoom - 4), Math.max(12, zoom - 2), zoom].filter((z, i, all) => all.indexOf(z) === i)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  ctx.imageSmoothingQuality = 'high'
  if (v.turn) {
    ctx.translate(w / 2, h / 2)
    ctx.rotate(v.turn)
    ctx.translate(-w / 2, -h / 2)
  }
  const wanted: string[] = []
  for (const z of layers) {
    for (const t of covering(g, v, halfW, halfH, z)) {
      const img = photos.get(t.url)
      if (!img) wanted.push(t.url)
      else if (img.complete && img.naturalWidth) {
        // medio píxel de más: sin él se ven las juntas entre fotos
        ctx.drawImage(img, w / 2 + (t.x - v.cx) * scale, h / 2 + (t.z - v.cz) * scale, t.w * scale + 0.6, t.h * scale + 0.6)
      }
    }
  }
  preload(wanted, true)
}

/** Al abrir una vuelta: la foto de todo el circuito y una tira a lo largo de la pista, para que seguir el coche no espere. */
export function warmUp(g: Ref, x: number[], z: number[]): void {
  const pad = 400
  const all = tilesFor(g, Math.min(...x) - pad, Math.max(...x) + pad, Math.min(...z) - pad, Math.max(...z) + pad, 30)
  const along = new Map<string, Tile>()
  for (let i = 0; i < x.length; i += 6) for (const t of tilesFor(g, x[i] - 60, x[i] + 60, z[i] - 60, z[i] + 60, 9, 17)) along.set(t.url, t)
  preload([...all, ...along.values()].map((t) => t.url))
}
