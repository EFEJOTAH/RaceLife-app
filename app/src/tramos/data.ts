// Lo que se pide a internet para un tramo: relieve y ortofoto de servicios abiertos.
import type { LatLon } from '../lib/geo'
import { canvas, encode } from './textures'
import { cellsAlong, projector } from './geo'
import { canopyPoints } from './scenery'
import type { StageInput } from './geometry'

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

/** Fotos aéreas en memoria (256 KB cada una): de sobra para los cuadrados vecinos, sin guardar 30 km enteros. */
const MAX_TILES = 200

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
        tiles.delete(url)
        tiles.set(url, tile) // al final: se sueltan primero las que hace más que no se usan
        if (tiles.size > MAX_TILES) tiles.delete(tiles.keys().next().value!)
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
