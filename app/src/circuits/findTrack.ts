// Encontrar en el mapa el trazado real de un circuito: el dibujado como pista, el de carretera o el que se saca del asfalto.
import { overpass, fetchTrack, searchPlaces } from '../osm/client'
import { parseOverpassWays, pickTrace } from '../osm/parse'
import type { Place } from '../osm/types'

type Points = [number, number][]

// como llaman los juegos a circuitos que en el mapa tienen otro nombre
const REAL_NAMES: [RegExp, string][] = [
  [/bathurst/i, 'Mount Panorama Circuit'], [/\bspa\b/i, 'Circuit de Spa-Francorchamps'], [/monza/i, 'Autodromo Nazionale Monza'],
  [/imola/i, 'Autodromo Enzo e Dino Ferrari'], [/n[uü]rburg/i, 'Nürburgring'], [/laguna/i, 'WeatherTech Raceway Laguna Seca'],
  [/suzuka/i, 'Suzuka International Racing Course'], [/red ?bull/i, 'Red Bull Ring'], [/mugello/i, 'Autodromo del Mugello'],
]
export const realName = (name: string) => REAL_NAMES.find(([re]) => re.test(name))?.[1] ?? name

// los circuitos que van por carreteras públicas no están marcados como pista, pero sí como relación «circuit»
async function trackAt(place: Place, name: string) {
  try {
    return await fetchTrack(place, 'circuit', name)
  } catch (e) {
    const t = pickTrace(parseOverpassWays(await overpass(`[out:json][timeout:25];relation["type"="circuit"](around:6000,${place.lat},${place.lon});way(r);out geom;`)))
    if (!t) throw e
    return t
  }
}

/** El trazado del circuito que se llama así. */
export async function findTrack(name: string) {
  const place = (await searchPlaces(name))[0]
  if (!place) throw new Error('No encuentro ese sitio en el mapa. Prueba con su nombre real.')
  return trackAt(place, name)
}

/** El asfalto de pista alrededor de un trazado. Primero el servidor de OpenStreetMap, que contesta en un segundo; Overpass va saturado a ratos y queda de reserva. */
export async function roadsAround(trace: Points): Promise<Points[]> {
  const lat = trace.map((p) => p[0]), lon = trace.map((p) => p[1]), pad = 0.006
  const [s, w, n, e] = [Math.min(...lat) - pad, Math.min(...lon) - pad, Math.max(...lat) + pad, Math.max(...lon) + pad]
  const wanted = (t: Record<string, string> = {}) => t.highway === 'raceway' && t.sport !== 'karting' && !/kart|rally|pit/i.test(t.name ?? '')
  try {
    const res = await fetch(`https://api.openstreetmap.org/api/0.6/map.json?bbox=${w},${s},${e},${n}`, { signal: AbortSignal.timeout(20_000) })
    if (!res.ok) throw new Error(String(res.status))
    const { elements } = (await res.json()) as { elements: { type: string; id: number; lat: number; lon: number; nodes?: number[]; tags?: Record<string, string> }[] }
    const nodes = new Map(elements.filter((x) => x.type === 'node').map((x) => [x.id, [x.lat, x.lon] as [number, number]]))
    return elements.filter((x) => x.type === 'way' && wanted(x.tags)).map((x) => x.nodes!.map((id) => nodes.get(id)).filter((p) => p !== undefined))
  } catch {
    const data = await overpass(`[out:json][timeout:25];way["highway"="raceway"](${s},${w},${n},${e});out geom;`)
    return parseOverpassWays(data).filter((x) => wanted(x.tags)).map((x) => x.points as Points)
  }
}
