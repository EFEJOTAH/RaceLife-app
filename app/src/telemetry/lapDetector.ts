/**
 * Detecta vueltas en juegos que no las cuentan (BeamNG.drive) mirando la posición: una vuelta se cierra cuando el coche vuelve al
 * punto por el que empezó, después de haberse alejado y de haber recorrido un trayecto largo.
 * El instante de la vuelta es el de máxima cercanía al punto de salida, no el de entrar en el radio.
 */
export interface LapDetectorOptions {
  /** radio alrededor del punto de salida que cuenta como «meta» (m) */
  radiusM?: number
  /** distancia mínima recorrida para que sea una vuelta (m) */
  minLapM?: number
  /** cuánto hay que alejarse del punto de salida antes de que pueda cerrarse una vuelta (m) */
  leaveM?: number
  /** velocidad mínima (km/h) para fijar el punto de salida y para cerrar vuelta */
  minKmh?: number
}

export function createLapDetector(opts: LapDetectorOptions = {}) {
  const radius = opts.radiusM ?? 30
  const minLap = opts.minLapM ?? 500
  const leave = opts.leaveM ?? radius * 3
  const minKmh = opts.minKmh ?? 15

  let origin: { x: number; z: number } | undefined
  let lapStartTs = 0
  let lapDist = 0
  let prev: { x: number; z: number; ts: number } | undefined
  let away = false // ¿ya se ha alejado lo suficiente del punto de salida en esta vuelta?
  let inside: { ts: number; d: number } | undefined // mejor instante dentro del radio
  let lapNo = 0

  return {
    /** Una muestra de posición. Devuelve la vuelta si esta muestra la cierra. */
    update(s: { x: number; z: number; ts: number; kmh: number }): { lap: number; ms: number; at: number } | undefined {
      if (![s.x, s.z, s.ts, s.kmh].every(Number.isFinite)) return undefined
      if (!origin) {
        if (s.kmh < minKmh) return undefined // la salida se fija al ponerse en marcha, no con el coche parado
        origin = { x: s.x, z: s.z }
        lapStartTs = s.ts
        prev = { x: s.x, z: s.z, ts: s.ts }
        return undefined
      }
      const p = prev!
      lapDist += Math.hypot(s.x - p.x, s.z - p.z)
      prev = { x: s.x, z: s.z, ts: s.ts }
      const d = Math.hypot(s.x - origin.x, s.z - origin.z)

      if (d > leave) away = true
      if (away && lapDist >= minLap && s.kmh >= minKmh && (d <= radius || inside)) {
        // el punto del último tramo recorrido que más se acerca a la salida, aunque caiga entre dos muestras
        const vx = s.x - p.x
        const vz = s.z - p.z
        const len = vx * vx + vz * vz
        const u = len ? Math.min(1, Math.max(0, ((origin.x - p.x) * vx + (origin.z - p.z) * vz) / len)) : 1
        const near = Math.hypot(p.x + vx * u - origin.x, p.z + vz * u - origin.z)
        if (near <= radius && (!inside || near < inside.d)) inside = { ts: p.ts + (s.ts - p.ts) * u, d: near }
      }
      if (inside && d > radius) {
        // salió del radio: la meta se cruzó en el punto más cercano
        const at = inside.ts
        const ms = Math.round(at - lapStartTs)
        lapStartTs = at
        lapDist = 0
        away = false
        inside = undefined
        lapNo++
        return ms > 0 ? { lap: lapNo, ms, at } : undefined
      }
      return undefined
    },
    reset() {
      origin = undefined
      prev = undefined
      away = false
      inside = undefined
      lapDist = 0
      lapNo = 0
    },
  }
}
