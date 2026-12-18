// Lo que necesita el navegador: relieve y ortofoto de servicios abiertos, texturas e imágenes de la pista.
import type { LatLon } from '../lib/geo'
import { cellsAlong, projector, type XZ } from './geo'
import type { PropKind } from './props'
import { canopyPoints } from './scenery'
import type { Stage, StageFile, StageInput } from './build'

const TERRARIUM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium'
const PNOA = 'https://www.ign.es/wmts/pnoa-ma?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=OI.OrthoimageCoverage&STYLE=default&FORMAT=image/jpeg&TILEMATRIXSET=GoogleMapsCompatible'

/** Posición en teselas (Web Mercator) de una coordenada. */
export const tileX = (lon: number, z: number) => ((lon + 180) / 360) * 2 ** z
export const tileY = (lat: number, z: number) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z
export const lonAt = (x: number, z: number) => (x / 2 ** z) * 360 - 180
export const latAt = (y: number, z: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI

async function image(url: string): Promise<ImageBitmap> {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) })
  if (!res.ok) throw new Error('El servicio de mapas no responde ahora. Inténtalo más tarde.')
  return createImageBitmap(await res.blob())
}
const canvas = (w: number, h: number) => {
  const c = new OffscreenCanvas(w, h)
  return { c, g: c.getContext('2d', { willReadFrequently: true })! }
}
const encode = async (c: OffscreenCanvas, type = 'image/png') => new Uint8Array(await (await c.convertToBlob({ type, quality: 0.85 })).arrayBuffer())

const MDT = 'https://servicios.idee.es/wcs-inspire/mdt?service=WCS&version=2.0.1&request=GetCoverage&CoverageId=Elevacion4258_5&format=application/asc'
/** Trozos del relieve del IGN: grados de latitud y de longitud. */
const MDT_LAT = 0.008
const MDT_LON = 0.01

/** Rejilla «ArcInfo ASCII» (puede venir envuelta en multipart): devuelve la altura en una coordenada o undefined. */
export function parseAsc(text: string): ((p: LatLon) => number | undefined) | undefined {
  const head = (key: string) => Number(new RegExp(`^\\s*${key}\\s+(\\S+)`, 'im').exec(text)?.[1])
  const [cols, rows, x0, y0, size] = ['ncols', 'nrows', 'xllcorner', 'yllcorner', 'cellsize'].map(head)
  if (![cols, rows, x0, y0, size].every(Number.isFinite)) return undefined
  const nodata = head('nodata_value')
  const values = text.slice(text.search(/cellsize/i)).split('\n').slice(1).join(' ').split(/\s+/).filter((v) => /^-?\d/.test(v)).map(Number)
  if (values.length < cols * rows) return undefined
  const at = (i: number, j: number) => {
    const v = values[Math.min(rows - 1, Math.max(0, j)) * cols + Math.min(cols - 1, Math.max(0, i))]
    return v === nodata || v <= -999 ? NaN : v
  }
  return ([lat, lon]) => {
    // las filas van de norte a sur
    const px = (lon - x0) / size - 0.5
    const py = rows - (lat - y0) / size - 0.5
    const [i, j] = [Math.floor(px), Math.floor(py)]
    const [fx, fy] = [px - i, py - j]
    const h = (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy
    return Number.isFinite(h) ? h : undefined
  }
}

/** En España, el relieve del IGN medido con láser (5 m). Lo que no responda se queda con el relieve general. */
async function fineHeights(points: LatLon[]): Promise<(p: LatLon) => number | undefined> {
  const grids = new Map<string, (p: LatLon) => number | undefined>()
  const cells = cellsAlong(points, MDT_LAT, MDT_LON, 250)
  const key = ([lat, lon]: LatLon) => `${Math.floor(lat / MDT_LAT)},${Math.floor(lon / MDT_LON)}`
  let next = 0
  const worker = async () => {
    while (next < cells.length) {
      const [s, w, n, e] = cells[next++]
      try {
        const res = await fetch(`${MDT}&subset=Lat(${s.toFixed(5)},${n.toFixed(5)})&subset=Long(${w.toFixed(5)},${e.toFixed(5)})`, { signal: AbortSignal.timeout(30_000) })
        const grid = res.ok ? parseAsc(await res.text()) : undefined
        if (grid) grids.set(key([(s + n) / 2, (w + e) / 2]), grid)
      } catch {
        // sin este trozo: relieve general
      }
    }
  }
  await Promise.all([worker(), worker(), worker()])
  return (p) => grids.get(key(p))?.(p)
}

/** Altitud de cualquier punto del rectángulo que rodea al recorrido (con 500 m de margen). */
export async function loadHeights(points: LatLon[]): Promise<(p: LatLon) => number> {
  const coarse = await tileHeights(points)
  const [lat, lon] = points[0]
  if (!(lat > 27 && lat < 44 && lon > -19 && lon < 4.5)) return coarse
  const fine = await fineHeights(points)
  return (p) => fine(p) ?? coarse(p)
}

async function tileHeights(points: LatLon[]): Promise<(p: LatLon) => number> {
  const Z = 14
  const lats = points.map((p) => p[0])
  const lons = points.map((p) => p[1])
  const margin = 0.007
  const x0 = Math.floor(tileX(Math.min(...lons) - margin, Z))
  const x1 = Math.floor(tileX(Math.max(...lons) + margin, Z))
  const y0 = Math.floor(tileY(Math.max(...lats) + margin, Z))
  const y1 = Math.floor(tileY(Math.min(...lats) - margin, Z))
  const w = (x1 - x0 + 1) * 256
  const h = (y1 - y0 + 1) * 256
  if (w * h > 24_000_000) throw new Error('El recorrido ocupa una zona demasiado grande.')
  const heights = new Float32Array(w * h)
  const { g } = canvas(256, 256)
  for (let tx = x0; tx <= x1; tx++) {
    for (let ty = y0; ty <= y1; ty++) {
      g.drawImage(await image(`${TERRARIUM}/${Z}/${tx}/${ty}.png`), 0, 0)
      const d = g.getImageData(0, 0, 256, 256).data
      for (let i = 0; i < 65536; i++) heights[(ty - y0) * 256 * w + Math.floor(i / 256) * w + (tx - x0) * 256 + (i % 256)] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768
    }
  }
  return ([lat, lon]) => {
    const px = Math.min(w - 1.001, Math.max(0, (tileX(lon, Z) - x0) * 256 - 0.5))
    const py = Math.min(h - 1.001, Math.max(0, (tileY(lat, Z) - y0) * 256 - 0.5))
    const [i, j] = [Math.floor(px), Math.floor(py)]
    const [fx, fy] = [px - i, py - j]
    const at = (a: number, b: number) => heights[b * w + a]
    return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy
  }
}

/** Ortofoto PNOA (solo cubre España): devuelve undefined donde sale en blanco. */
export function aerial() {
  const tiles = new Map<string, Promise<ImageBitmap>>()
  const Z = 18
  const draw = async ([north, west, south, east]: [number, number, number, number]) => {
    const [x0, x1, y0, y1] = [tileX(west, Z), tileX(east, Z), tileY(north, Z), tileY(south, Z)]
    const { c, g } = canvas(512, 512)
    const sx = 512 / (x1 - x0)
    const sy = 512 / (y1 - y0)
    const jobs: Promise<void>[] = []
    for (let tx = Math.floor(x0); tx <= Math.floor(x1); tx++) {
      for (let ty = Math.floor(y0); ty <= Math.floor(y1); ty++) {
        const url = `${PNOA}&TILEMATRIX=${Z}&TILEROW=${ty}&TILECOL=${tx}`
        const tile = tiles.get(url) ?? image(url)
        tiles.set(url, tile)
        jobs.push(tile.then((bmp) => g.drawImage(bmp, (tx - x0) * sx, (ty - y0) * sy, sx + 0.5, sy + 0.5)))
      }
    }
    await Promise.all(jobs)
    return { c, d: g.getImageData(0, 0, 512, 512).data }
  }
  const photo: NonNullable<StageInput['photo']> = async (bounds) => {
    const { c, d } = await draw(bounds)
    let blank = 0
    for (let i = 0; i < d.length; i += 4 * 97) if (d[i] > 250 && d[i + 1] > 250 && d[i + 2] > 250) blank++
    return blank > (d.length / (4 * 97)) * 0.6 ? undefined : encode(c, 'image/jpeg')
  }
  /** Árboles que se ven en la ortofoto a los lados del recorrido. */
  const trees = async (points: LatLon[], progress: (done: number, total: number) => void): Promise<LatLon[]> => {
    const cells = cellsAlong(points, 0.0017, 0.0023, 90)
    const out: LatLon[] = []
    for (const [i, [s, w, n, e]] of cells.entries()) {
      progress(i + 1, cells.length)
      const { d } = await draw([n, w, s, e])
      for (const [u, v] of canopyPoints(d, 512, 512, 13)) out.push([n - v * (n - s), w + u * (e - w)])
    }
    return out
  }
  return { photo, trees }
}

/** Grano de color para asfalto, tierra y hierba. */
function noise(rgb: [number, number, number], spread: number, extra?: (g: OffscreenCanvasRenderingContext2D) => void) {
  const { c, g } = canvas(256, 256)
  const img = g.createImageData(256, 256)
  let seed = 7
  for (let i = 0; i < img.data.length; i += 4) {
    seed = (seed * 48271) % 2147483647
    const d = ((seed % 1000) / 1000 - 0.5) * spread
    img.data.set([rgb[0] + d, rgb[1] + d, rgb[2] + d, 255], i)
  }
  g.putImageData(img, 0, 0)
  extra?.(g)
  return encode(c)
}

/** Dibujo sobre fondo transparente (vallas y hojas). */
function paint(draw: (g: OffscreenCanvasRenderingContext2D, rnd: () => number) => void) {
  const { c, g } = canvas(256, 256)
  let seed = 23
  draw(g, () => (seed = (seed * 48271) % 2147483647) / 2147483647)
  return encode(c)
}

function leaves(g: OffscreenCanvasRenderingContext2D, rnd: () => number, count: number, keep: (x: number, y: number) => boolean) {
  for (let i = 0; i < count; i++) {
    const [x, y] = [rnd() * 256, rnd() * 256]
    if (!keep(x, y)) continue
    g.fillStyle = `rgb(${40 + rnd() * 45},${70 + rnd() * 60},${28 + rnd() * 30})`
    g.beginPath()
    g.ellipse(x, y, 4 + rnd() * 5, 2 + rnd() * 3, rnd() * 3.14, 0, 6.29)
    g.fill()
  }
}

/** Mampostería: piedras de tamaños distintos con su junta. */
function stones(g: OffscreenCanvasRenderingContext2D) {
  let seed = 5
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  g.fillStyle = '#6f675b'
  g.fillRect(0, 0, 256, 256)
  for (let y = 0; y < 256; y += 21) {
    for (let x = -30 * rnd(); x < 256; ) {
      const w = 22 + rnd() * 34
      const tone = 105 + rnd() * 60
      g.fillStyle = `rgb(${tone + 8},${tone},${tone - 14})`
      g.beginPath()
      g.roundRect(x + 2, y + 2, w - 3, 18, 6)
      g.fill()
      x += w
    }
  }
}

/** Una ventana en el centro del paño (una planta de 3 m por cada 4 m de fachada). */
function windowOn(g: OffscreenCanvasRenderingContext2D, frame: string) {
  g.fillStyle = frame
  g.fillRect(94, 74, 68, 96)
  g.fillStyle = '#26343f'
  g.fillRect(101, 81, 54, 82)
  g.fillStyle = frame
  g.fillRect(126, 81, 4, 82)
  g.fillRect(101, 118, 54, 4)
  g.fillStyle = '#b8b0a2'
  g.fillRect(88, 170, 80, 8)
}

async function propTextures(): Promise<Record<PropKind, Uint8Array>> {
  return {
    stone: await noise([120, 112, 98], 20, (g) => { stones(g); windowOn(g, '#5a3d28') }),
    plaster: await noise([222, 216, 202], 16, (g) => windowOn(g, '#6b4a2f')),
    ochre: await noise([196, 158, 108], 20, (g) => windowOn(g, '#e8e2d4')),
    door: await noise([104, 70, 44], 22, (g) => {
      g.fillStyle = '#4a2f1c'
      for (let x = 0; x < 256; x += 42) g.fillRect(x, 0, 4, 256)
      g.fillRect(0, 0, 256, 12)
    }),
    roof: await noise([70, 74, 80], 34, (g) => {
      g.fillStyle = '#35393f'
      for (let y = 0; y < 256; y += 24) g.fillRect(0, y, 256, 3)
    }),
    fence: await paint((g, rnd) => {
      for (const [x, y, w, h] of [[0, 20, 18, 236], [0, 62, 256, 22], [0, 160, 256, 22]]) {
        g.fillStyle = `rgb(${112 + rnd() * 20},${82 + rnd() * 16},${54})`
        g.fillRect(x, y, w, h)
      }
    }),
    stonewall: await noise([120, 112, 98], 20, stones),
    rail: await paint((g) => {
      g.fillStyle = '#8d949b'
      g.fillRect(120, 90, 16, 166)
      g.fillStyle = '#c4cad0'
      g.fillRect(0, 12, 256, 92)
      g.fillStyle = '#7f868e'
      g.fillRect(0, 36, 256, 12)
      g.fillRect(0, 70, 256, 12)
    }),
    hedge: await noise([44, 68, 34], 40, (g) => {
      let seed = 9
      leaves(g, () => (seed = (seed * 48271) % 2147483647) / 2147483647, 1400, () => true)
    }),
    pole: await noise([96, 76, 56], 34),
    trunk: await noise([92, 76, 60], 50, (g) => {
      g.fillStyle = 'rgba(40,30,22,.5)'
      for (let x = 7; x < 256; x += 31) g.fillRect(x, 0, 6, 256)
    }),
    crown: await paint((g, rnd) => leaves(g, rnd, 2600, (x, y) => ((x - 128) / 122) ** 2 + ((y - 124) / 120) ** 2 < 1 - rnd() * 0.35)),
  }
}

export async function stageTextures(unpaved: boolean, scenery = false): Promise<StageInput['textures']> {
  return {
    props: scenery ? await propTextures() : undefined,
    road: await (unpaved
      ? noise([150, 122, 88], 46)
      : noise([72, 72, 74], 30, (g) => {
          g.fillStyle = '#c8c8c4'
          g.fillRect(6, 0, 5, 256)
          g.fillRect(245, 0, 5, 256)
        })),
    verge: await noise([128, 112, 84], 56),
    ground: await noise([92, 108, 62], 40),
    gate: await noise([200, 34, 34], 12, (g) => {
      g.fillStyle = '#f2f2f2'
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) g.fillRect(i * 64, j * 64, 64, 64)
    }),
  }
}

function drawLine(g: OffscreenCanvasRenderingContext2D, pts: XZ[], width: number) {
  g.strokeStyle = '#fff'
  g.lineWidth = width
  g.lineJoin = g.lineCap = 'round'
  g.beginPath()
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
  g.stroke()
}

/** Minimapa del juego y portada/silueta para los menús. */
export async function stageImages(stage: Stage): Promise<StageFile[]> {
  const { map, line } = stage
  const mini = canvas(map.width, map.height)
  drawLine(mini.g, line.map(([x, z]): XZ => [(x + map.xOffset) / map.scale, (z + map.zOffset) / map.scale]), 10)
  const fit = (bg: string | undefined) => {
    const { c, g } = canvas(355, 200)
    if (bg) {
      g.fillStyle = bg
      g.fillRect(0, 0, 355, 200)
    }
    const xs = line.map((p) => p[0])
    const zs = line.map((p) => p[1])
    const k = Math.min(320 / (Math.max(...xs) - Math.min(...xs) || 1), 165 / (Math.max(...zs) - Math.min(...zs) || 1))
    drawLine(g, line.map(([x, z]): XZ => [177 + (x - (Math.max(...xs) + Math.min(...xs)) / 2) * k, 100 + (z - (Math.max(...zs) + Math.min(...zs)) / 2) * k]), 4)
    return c
  }
  return [
    { path: 'map.png', data: await encode(mini.c) },
    { path: 'ui/preview.png', data: await encode(fit('#1c1c1e')) },
    { path: 'ui/outline.png', data: await encode(fit(undefined)) },
  ]
}

/** Rectángulo [sur, oeste, norte, este] alrededor de los puntos marcados, con sitio para que la carretera dé rodeos. */
export function searchBounds(points: LatLon[]): [number, number, number, number] {
  const proj = projector(points[0])
  const xz = points.map(proj.to)
  const span = Math.max(...xz.map((p) => Math.abs(p[0])), ...xz.map((p) => Math.abs(p[1])))
  const margin = Math.min(3000, 600 + span * 0.35) / 110_000
  const lats = points.map((p) => p[0])
  const lons = points.map((p) => p[1])
  return [Math.min(...lats) - margin, Math.min(...lons) - margin * 1.3, Math.max(...lats) + margin, Math.max(...lons) + margin * 1.3]
}
