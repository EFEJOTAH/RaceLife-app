import { chainWays, simplifyTrace, traceLengthKm, type LatLon } from '../lib/geo'
import type { CircuitKind } from '../domain/types'
import type { Place, TrackResult, Way } from './types'

const MAX_TRACE_POINTS = 500

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Número desde un número o desde un texto numérico (Nominatim manda lat/lon como texto). */
function num(v: unknown): number | undefined {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v)
    return Number.isFinite(n) ? n : undefined
  }
  return undefined
}

const validPoint = (lat: number | undefined, lon: number | undefined): lat is number =>
  lat !== undefined && lon !== undefined && Math.abs(lat) <= 90 && Math.abs(lon) <= 180

export function parseNominatim(json: unknown): Place[] {
  if (!Array.isArray(json)) return []
  const places: Place[] = []
  for (const item of json) {
    if (!isObj(item)) continue
    const lat = num(item.lat)
    const lon = num(item.lon)
    if (!validPoint(lat, lon) || lon === undefined) continue
    const name = [item.display_name, item.name].find((n): n is string => typeof n === 'string' && n.trim() !== '')
    if (!name) continue

    const id =
      typeof item.osm_type === 'string' && item.osm_id !== undefined
        ? `${item.osm_type}${item.osm_id}`
        : `lugar${item.place_id ?? `${lat},${lon}`}`
    const group = item.category ?? item.class
    const kind = [group, item.type].filter((x): x is string => typeof x === 'string').join('/')

    // Nominatim: [sur, norte, oeste, este] → [sur, oeste, norte, este]
    const b = Array.isArray(item.boundingbox) ? item.boundingbox.map(num) : []
    const bbox =
      b.length === 4 && b.every((x) => x !== undefined)
        ? ([b[0], b[2], b[1], b[3]] as [number, number, number, number])
        : undefined

    places.push({ id, name, lat, lon, ...(bbox ? { bbox } : {}), kind })
  }
  return places
}

export function parseOverpassWays(json: unknown): Way[] {
  if (!isObj(json) || !Array.isArray(json.elements)) return []
  const ways: Way[] = []
  for (const el of json.elements) {
    if (!isObj(el) || el.type !== 'way' || typeof el.id !== 'number' || !Array.isArray(el.geometry)) continue

    const points: LatLon[] = []
    let ok = true
    for (const g of el.geometry) {
      const lat = isObj(g) ? num(g.lat) : undefined
      const lon = isObj(g) ? num(g.lon) : undefined
      if (!isObj(g) || !validPoint(lat, lon) || lon === undefined) {
        ok = false // un punto roto invalida el tramo entero: no se arregla ni se rellena
        break
      }
      points.push([lat as number, lon])
    }
    if (!ok || points.length < 2) continue

    const tags: Record<string, string> = {}
    if (isObj(el.tags)) for (const [k, v] of Object.entries(el.tags)) if (typeof v === 'string') tags[k] = v
    ways.push({ id: el.id, tags, points })
  }
  return ways
}

/**
 * Tramos que no son el circuito principal. Con los datos reales de Monza: la pista de boxes es un tramo llamado
 * «Pit Lane»; el óvalo y el «Ex Circuito Pirelli» llevan `historic=ruins`; hay tramos `area=yes` y
 * `access=private` (talleres y paddock). OJO: `access=no` NO se excluye: es la etiqueta del circuito principal.
 * `access=private` es la exclusión «blanda»: muchas pistas privadas o de club lo llevan en el bucle entero.
 */
function isAuxiliary(tags: Record<string, string>, strictPrivate: boolean): boolean {
  return (
    'service' in tags ||
    'historic' in tags ||
    tags.area === 'yes' ||
    (strictPrivate && tags.access === 'private') ||
    tags.raceway === 'pit_lane' ||
    /\bpit\s*lane\b|\bpaddock\b|\bboxes?\b/i.test(tags.name ?? '')
  )
}

function build(ways: Way[]): TrackResult | undefined {
  if (ways.length === 0) return undefined
  const { points, closed } = chainWays(ways.map((w) => w.points))
  if (points.length < 2) return undefined
  const lengthKm = traceLengthKm(points) // se mide antes de simplificar
  if (lengthKm === 0) return undefined
  return { trace: simplifyTrace(points, MAX_TRACE_POINTS), closed, lengthKm }
}

/**
 * Elige y une los tramos del circuito principal, y lo reduce a ≤ 500 puntos. Para tramos y carreteras la consulta
 * ya filtró por el nombre exacto, así que no se descarta nada. Para circuitos se excluyen los auxiliares; si así
 * no sale un bucle cerrado, se repite sin la exclusión de `access=private` y se queda con ese si cierra.
 */
export function pickTrace(ways: Way[], kind: CircuitKind = 'circuit'): TrackResult | undefined {
  if (kind !== 'circuit') return build(ways)
  const strict = build(ways.filter((w) => !isAuxiliary(w.tags, true)))
  if (strict?.closed) return strict
  const relaxed = build(ways.filter((w) => !isAuxiliary(w.tags, false)))
  return !strict || relaxed?.closed ? relaxed ?? strict : strict
}
