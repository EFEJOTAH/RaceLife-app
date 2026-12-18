/** Con el tramo aún sin longitud conocida, un intento que acaba con el cronómetro quieto se da por terminado a partir de este recorrido (m). */
export const MIN_UNKNOWN_STAGE_M = 1000

/**
 * ¿Llegó a meta un intento cuyo cronómetro se quedó quieto con el coche parado?
 * Si ya se conoce la longitud del tramo, tiene que haber recorrido el 95 %; si es un tramo nuevo (sin longitud), basta con un kilómetro:
 * antes el primer intento de un tramo nuevo se descartaba siempre y su tiempo no se guardaba nunca.
 */
const MAX_AVG_KMH = 300 // ningún tramo se hace a más media que esta

/**
 * ¿Es posible una longitud de tramo con su mejor tiempo guardado? Una longitud mal medida (35 km con un tiempo de 2:30) haría
 * que ningún final se aceptara jamás: con una imposible se ignora y el circuito se vuelve a medir.
 */
export function lengthPlausible(km: number, bestMs?: number): boolean {
  return !bestMs || km <= (bestMs / 3600000) * MAX_AVG_KMH
}

export function reachedFinish(knownKm: number | undefined, distanceM: number): boolean {
  return distanceM >= (knownKm ? knownKm * 950 : MIN_UNKNOWN_STAGE_M)
}
