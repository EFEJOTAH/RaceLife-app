import type { CircuitInput } from '../db/repo'
import type { Circuit } from '../domain/types'
import { haversineKm, simplifyTrace, traceLengthKm, type LatLon } from '../lib/geo'
import type { TrackResult } from './types'

const round3 = (n: number) => Math.round(n * 1000) / 1000

/**
 * Entrada para `saveCircuit` con el trazado de OpenStreetMap puesto. No toca ningún otro campo, y la longitud
 * calculada solo se propone si el circuito no tiene una (una longitud escrita por el usuario, incluso 0, manda).
 */
export function applyTrace(circuit: Circuit, result: Pick<TrackResult, 'trace' | 'lengthKm'>, source: 'osm' | 'ai' | 'manual' = 'osm'): CircuitInput {
  const { updatedAt: _updatedAt, ...rest } = circuit
  return {
    ...rest,
    trace: result.trace.map(([lat, lon]) => [lat, lon]),
    traceSource: source,
    // la longitud de un dibujo de la IA o de unos puntos sueltos no es fiable: solo se propone la medida de OpenStreetMap
    ...(source === 'osm' && circuit.lengthKm === undefined ? { lengthKm: round3(result.lengthKm) } : {}),
  }
}

/** Entrada para `saveCircuit` sin trazado: las claves se quitan, no se dejan como `undefined`. */
export function clearTrace(circuit: Circuit): CircuitInput {
  const { updatedAt: _updatedAt, trace: _trace, traceSource: _traceSource, ...rest } = circuit
  return rest
}

const MIN_MANUAL_POINTS = 3
const MAX_TRACE_POINTS = 500
const MIN_SPREAD_KM = 0.15
const CLOSE_KM = 0.3 // meta y último punto a menos de esto: el recorrido se cierra



/**
 * Convierte los puntos que el usuario pegó (por ejemplo desde Google Maps) en un trazado: se cierra si vuelve a la meta
 * y se reduce a ≤ 500 puntos conservando el primero y el último. Lanza un Error en español si no hay trazado posible.
 */
export function trackFromPoints(points: LatLon[]): TrackResult {
  if (points.length < MIN_MANUAL_POINTS) {
    throw new Error(`Para dibujar el trazado hacen falta al menos ${MIN_MANUAL_POINTS} puntos.`)
  }
  const lats = points.map((p) => p[0])
  const lons = points.map((p) => p[1])
  if (haversineKm([Math.min(...lats), Math.min(...lons)], [Math.max(...lats), Math.max(...lons)]) < MIN_SPREAD_KM) {
    throw new Error('Los puntos están muy juntos para ser un trazado: usa puntos a lo largo del recorrido.')
  }
  const pts: LatLon[] = points.map(([lat, lon]) => [lat, lon])
  const closed = haversineKm(pts[0], pts[pts.length - 1]) < CLOSE_KM
  if (closed) pts.push([pts[0][0], pts[0][1]])
  const lengthKm = traceLengthKm(pts)
  return { trace: pts.length > MAX_TRACE_POINTS ? simplifyTrace(pts, MAX_TRACE_POINTS) : pts, closed, lengthKm }
}
