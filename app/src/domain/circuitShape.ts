import { haversineKm, type LatLon } from '../lib/geo'
import type { CircuitKind } from './types'

/** Salida y meta a menos de esto (km): el recorrido es cerrado. Es el mismo criterio con el que se cierran los trazados de OSM y de la IA. */
export const CLOSE_KM = 0.3

/** ¿El trazado vuelve al punto de salida? Con menos de dos puntos no hay recorrido. */
export const isClosedTrace = (trace: readonly LatLon[]): boolean =>
  trace.length >= 2 && haversineKm(trace[0], trace[trace.length - 1]) < CLOSE_KM

/** Un circuito cuyo recorrido no se cierra es un tramo. Las carreteras no se tocan, y un tramo marcado a mano sigue siéndolo. */
export function stageIfOpen(kind: CircuitKind, trace?: readonly LatLon[]): CircuitKind {
  return kind === 'circuit' && trace && trace.length >= 2 && !isClosedTrace(trace) ? 'stage' : kind
}

/** Tipo de un circuito cuyo trazado acaba de dibujar la telemetría: cerrado es circuito y abierto es tramo, en cualquier simulador (las carreteras siguen siéndolo). */
export const kindFromTrace = (kind: CircuitKind, trace: readonly LatLon[]): CircuitKind => (kind === 'road' ? 'road' : isClosedTrace(trace) ? 'circuit' : 'stage')
