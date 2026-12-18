// Qué hacías con los pedales en cada punto de la vuelta, y dónde empiezas a frenar, sueltas y vuelves a acelerar.
import type { LapProfile } from './profile'

export type Pedal = 'brake' | 'gas' | 'coast'
export type Mark = { kind: 'brake' | 'release' | 'gas'; i: number }

export const pedalAt = (p: LapProfile, i: number): Pedal => (p.brake[i] >= 0.1 ? 'brake' : p.gas[i] >= 0.2 ? 'gas' : 'coast')

/** Trozos seguidos con el mismo pedal; cada uno incluye el primer punto del siguiente para que la línea no se corte. */
export function pedalRuns(p: LapProfile): { pedal: Pedal; from: number; to: number }[] {
  const out: { pedal: Pedal; from: number; to: number }[] = []
  for (let i = 0; i < p.speed.length; i++) {
    const pedal = pedalAt(p, i)
    const last = out[out.length - 1]
    if (last?.pedal === pedal) last.to = i
    else {
      if (last) last.to = i
      out.push({ pedal, from: i, to: i })
    }
  }
  return out
}

export function pedalMarks(p: LapProfile): Mark[] {
  const out: Mark[] = []
  const minLen = Math.max(2, Math.round(15 / p.step)) // menos de 15 m de freno es un toque
  let i = 0
  const n = p.speed.length
  while (i < n) {
    if (p.brake[i] < 0.1) {
      i++
      continue
    }
    const start = i
    while (i < n && p.brake[i] >= 0.04) i++
    if (i - start < minLen) continue
    out.push({ kind: 'brake', i: start }, { kind: 'release', i: Math.min(i, n - 1) })
    let g = i
    while (g < n && p.gas[g] < 0.2 && p.brake[g] < 0.1) g++
    if (g < n && p.brake[g] < 0.1) out.push({ kind: 'gas', i: g })
  }
  return out
}
