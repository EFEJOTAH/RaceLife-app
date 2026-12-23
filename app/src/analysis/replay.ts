// Dónde estaba el coche y qué hacía en un instante de una vuelta guardada.
import type { LapProfile } from './profile'

export interface Moment {
  x: number
  z: number
  /** rumbo en radianes, para orientar el coche: 0 mira hacia +z */
  heading: number
  kmh: number
  gas: number
  brake: number
  steer: number
  gear: number
}

/** Última muestra de la vuelta en o antes del instante `ms`. */
export function sampleAt(p: Pick<LapProfile, 't'>, ms: number): number {
  let lo = 0, hi = p.t.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (p.t[mid] <= ms) lo = mid
    else hi = mid - 1
  }
  return lo
}

export function momentAt(p: LapProfile, ms: number): Moment {
  const last = p.t.length - 1
  const lo = Math.min(sampleAt(p, ms), Math.max(0, last - 1)), hi = Math.min(last, lo + 1)
  const span = p.t[hi] - p.t[lo]
  const k = span > 0 ? Math.min(1, Math.max(0, (ms - p.t[lo]) / span)) : 0
  const mix = (a: number[]) => a[lo] + (a[hi] - a[lo]) * k
  // el rumbo de cada punto se mira con sus dos vecinos y se funde con el del siguiente: el coche gira sin tirones
  const dir = (i: number) => {
    const a = Math.max(0, i - 2), b = Math.min(last, i + 2)
    return Math.atan2(p.x[b] - p.x[a], p.z[b] - p.z[a])
  }
  const h0 = dir(lo), dh = dir(hi) - h0
  return { x: mix(p.x), z: mix(p.z), heading: h0 + Math.atan2(Math.sin(dh), Math.cos(dh)) * k, kmh: mix(p.speed), gas: mix(p.gas), brake: mix(p.brake), steer: mix(p.steer), gear: p.gear[lo] }
}
