// Lo que hay de verdad junto a la carretera: casas del Catastro (planta y pisos, España) y, de OpenStreetMap,
// vallas, muros, quitamiedos, setos, árboles, bosques y postes. Fuera de España las casas salen también de OSM.
import type { LatLon } from '../lib/geo'
import { overpass } from '../osm/client'
import { cellsAlong, projector, resample } from './geo'

export interface Building {
  ring: LatLon[]
  floors: number
}
export type BarrierKind = 'fence' | 'wall' | 'guard_rail' | 'hedge'
export interface Scenery {
  buildings: Building[]
  barriers: { kind: BarrierKind; line: LatLon[] }[]
  trees: LatLon[]
  woods: LatLon[][]
  poles: LatLon[]
}

const CATASTRO = 'https://ovc.catastro.meh.es/INSPIRE/wfsBU.aspx?service=WFS&version=2.0.0&request=GetFeature&typenames=bu:BuildingPart&srsname=EPSG::4326'
const BARRIERS: Record<string, BarrierKind> = { fence: 'fence', wall: 'wall', retaining_wall: 'wall', city_wall: 'wall', guard_rail: 'guard_rail', hedge: 'hedge' }

/** Partes de edificio del WFS INSPIRE del Catastro (coordenadas «lat lon»). Sin plantas sobre rasante no se dibuja. */
export function parseCatastro(xml: string): (Building & { id: string })[] {
  return xml.split('<bu-ext2d:BuildingPart ').slice(1).flatMap((part) => {
    const id = /gml:id="([^"]+)"/.exec(part)?.[1]
    const floors = Number(/numberOfFloorsAboveGround>(\d+)</.exec(part)?.[1] ?? 0)
    const list = /<gml:exterior>[\s\S]*?<gml:posList[^>]*>([^<]+)</.exec(part)?.[1]
    const n = (list ?? '').trim().split(/\s+/).map(Number)
    const ring = Array.from({ length: n.length >> 1 }, (_, i): LatLon => [n[i * 2], n[i * 2 + 1]])
    return id && floors > 0 && ring.length > 3 && ring.every(([a, b]) => Number.isFinite(a) && Number.isFinite(b)) ? [{ id, floors, ring }] : []
  })
}

interface Element {
  type: string
  lat?: number
  lon?: number
  tags?: Record<string, string>
  geometry?: ({ lat: number; lon: number } | null)[]
}

export function parseScenery(json: unknown): Scenery {
  const out: Scenery = { buildings: [], barriers: [], trees: [], woods: [], poles: [] }
  for (const el of (json as { elements?: Element[] })?.elements ?? []) {
    const t = el.tags ?? {}
    if (el.type === 'node') {
      if (!Number.isFinite(el.lat) || !Number.isFinite(el.lon)) continue
      const p: LatLon = [el.lat!, el.lon!]
      if (t.natural === 'tree') out.trees.push(p)
      else if (t.power === 'pole' || t.highway === 'street_lamp') out.poles.push(p)
      continue
    }
    const line = (el.geometry ?? []).flatMap((g): LatLon[] => (g && Number.isFinite(g.lat) && Number.isFinite(g.lon) ? [[g.lat, g.lon]] : []))
    if (line.length < 2) continue
    const kind = BARRIERS[t.barrier]
    if (t.building) out.buildings.push({ ring: line, floors: Math.min(12, Math.max(1, Math.round(Number(t['building:levels']) || Number(t.height) / 3 || 2))) })
    else if (kind) out.barriers.push({ kind, line })
    else if (t.natural === 'tree_row') out.trees.push(...along(line, 6))
    else if (t.natural === 'wood' || t.landuse === 'forest' || t.landuse === 'orchard') out.woods.push(line)
  }
  return out
}

/** Puntos cada `step` metros de una línea de coordenadas. */
function along(line: LatLon[], step: number): LatLon[] {
  const proj = projector(line[0])
  return resample(line.map(proj.to), step).map(proj.from)
}

/**
 * Árboles que se ven en la ortofoto (píxeles RGBA de w×h): copas verdes, oscuras y con grano; el prado es verde pero
 * claro y liso. Devuelve posiciones [u, v] de 0 a 1.
 */
export function canopyPoints(rgba: Uint8ClampedArray, w: number, h: number, step: number): [number, number][] {
  const out: [number, number][] = []
  let seed = 11
  const jitter = () => ((seed = (seed * 48271) % 2147483647) % 1000) / 1000 - 0.5
  for (let y = step / 2; y < h; y += step) {
    for (let x = step / 2; x < w; x += step) {
      const cx = Math.round(x + jitter() * step * 0.7)
      const cy = Math.round(y + jitter() * step * 0.7)
      let [green, light, light2, n] = [0, 0, 0, 0]
      for (let j = -3; j <= 3; j++) {
        for (let i = -3; i <= 3; i++) {
          const k = (Math.min(h - 1, Math.max(0, cy + j)) * w + Math.min(w - 1, Math.max(0, cx + i))) * 4
          const [r, g, b] = [rgba[k], rgba[k + 1], rgba[k + 2]]
          const l = (r + g + b) / 3
          green += g - Math.max(r, b)
          light += l
          light2 += l * l
          n++
        }
      }
      const mean = light / n
      const grain = Math.sqrt(Math.max(0, light2 / n - mean * mean))
      if (green / n > 3 && mean < 105 && grain > 9) out.push([cx / w, cy / h])
    }
  }
  return out
}

const inSpain = ([lat, lon]: LatLon) => lat > 27 && lat < 44 && lon > -19 && lon < 4.5

/** Descarga todo lo que hay a los lados del recorrido. Lo que falle se anota y el tramo sale sin ello. */
export async function loadScenery(points: LatLon[], progress: (text: string) => void = () => {}, send: typeof fetch = fetch): Promise<{ scenery: Scenery; warnings: string[] }> {
  const warnings: string[] = []
  const proj = projector(points[0])
  let length = 0
  const xz = points.map(proj.to)
  for (let i = 1; i < xz.length; i++) length += Math.hypot(xz[i][0] - xz[i - 1][0], xz[i][1] - xz[i - 1][1])
  // Overpass recibe la línea entera: como mucho unos 150 puntos para que quepa en la dirección
  const line = resample(xz, Math.max(60, length / 150)).map((p) => proj.from(p).map((c) => c.toFixed(5)).join(',')).join(',')
  const near = `(around:150,${line});`
  const query =
    `[out:json][timeout:90];(way["barrier"~"^(${Object.keys(BARRIERS).join('|')})$"]${near}way["building"]${near}` +
    `way["natural"~"^(tree_row|wood)$"]${near}way["landuse"~"^(forest|orchard)$"]${near}` +
    `node["natural"="tree"]${near}node["power"="pole"]${near}node["highway"="street_lamp"]${near});out tags geom;`
  progress('Buscando vallas, muros y árboles…')
  let scenery: Scenery = { buildings: [], barriers: [], trees: [], woods: [], poles: [] }
  try {
    scenery = parseScenery(await overpass(query, { fetch: send }))
  } catch (e) {
    warnings.push(`sin vallas ni árboles de OpenStreetMap (${(e as Error).message})`)
  }

  if (points.some(inSpain)) {
    const cells = cellsAlong(points, 0.004, 0.005, 90)
    const houses = new Map<string, Building>()
    let failed = 0
    let next = 0
    const worker = async () => {
      while (next < cells.length) {
        const at = next++
        progress(`Buscando las casas en el Catastro: ${at + 1} de ${cells.length}…`)
        const url = `${CATASTRO}&bbox=${cells[at].map((n) => n.toFixed(5)).join(',')}`
        try {
          const res = await send(url, { signal: AbortSignal.timeout(45_000) })
          if (!res.ok) throw new Error(String(res.status))
          for (const b of parseCatastro(await res.text())) houses.set(b.id, { ring: b.ring, floors: b.floors })
        } catch {
          failed++
        }
      }
    }
    await Promise.all([worker(), worker(), worker()])
    if (failed) warnings.push(`el Catastro no respondió en ${failed} de ${cells.length} zonas`)
    if (houses.size) scenery.buildings = [...houses.values()]
  }
  return { scenery, warnings }
}
