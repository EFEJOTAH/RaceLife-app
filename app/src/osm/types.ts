import type { LatLon } from '../lib/geo'

/** Un lugar devuelto por la búsqueda de Nominatim. */
export interface Place {
  /** `osm_type` + `osm_id`, p. ej. `way123`. */
  id: string
  /** Nombre completo para mostrar en la lista. */
  name: string
  lat: number
  lon: number
  /** [sur, oeste, norte, este] (Nominatim lo manda como [sur, norte, oeste, este]; aquí ya está reordenado). */
  bbox?: [number, number, number, number]
  /** `categoría/tipo`, p. ej. `leisure/sports_centre`. */
  kind: string
}

/** Un tramo de OpenStreetMap con su geometría. */
export interface Way {
  id: number
  tags: Record<string, string>
  points: LatLon[]
}

/** El trazado elegido para un circuito. */
export interface TrackResult {
  /** ≤ 500 puntos [lat, lon]. */
  trace: LatLon[]
  closed: boolean
  /** Longitud del trazado COMPLETO (antes de simplificar). */
  lengthKm: number
}
