import type { LapTrace } from '../domain/types'

export const OPTIMAL_ID = 'optimal'

/**
 * La vuelta óptima: la pista partida en tramos de `segM` metros y, en cada uno, lo que hiciste en tu vuelta más rápida de ese tramo.
 * `laps` son del mismo coche y circuito; hacen falta dos que midan lo mismo.
 */
export function optimalLap(laps: LapTrace[], segM = 200): LapTrace | undefined {
  const base = [...laps].filter((l) => !l.driver).sort((a, b) => a.ms - b.ms)[0]
  if (!base) return undefined
  const { step, length } = base.profile
  const same = laps.filter((l) => !l.driver && l.profile.step === step && Math.abs(l.profile.length - length) <= Math.max(30, length * 0.01))
  if (same.length < 2) return undefined
  const n = Math.min(...same.map((l) => l.profile.t.length))
  const chunk = Math.max(2, Math.round(segM / step))
  // la trazada del mapa es la de la mejor vuelta: coser posiciones de vueltas distintas daría saltos
  const out = { ...base.profile, speed: base.profile.speed.slice(0, n), brake: base.profile.brake.slice(0, n), gas: base.profile.gas.slice(0, n), steer: base.profile.steer.slice(0, n), gear: base.profile.gear.slice(0, n), t: base.profile.t.slice(0, n), x: base.profile.x.slice(0, n), z: base.profile.z.slice(0, n), rpm: base.profile.rpm?.slice(0, n), slip: base.profile.slip?.slice(0, n), wheel: base.profile.wheel?.slice(0, n), off: base.profile.off?.slice(0, n) }
  let time = base.profile.t[0]
  for (let from = 0; from < n - 1;) {
    let to = Math.min(n - 1, from + chunk)
    if (n - 1 - to < chunk / 2) to = n - 1 // el pico del final va con el último tramo
    const fast = same.reduce((a, b) => (b.profile.t[to] - b.profile.t[from] < a.profile.t[to] - a.profile.t[from] ? b : a), base).profile
    for (let i = from + 1; i <= to; i++) {
      for (const k of ['speed', 'brake', 'gas', 'steer', 'gear'] as const) out[k][i] = fast[k][i]
      if (out.rpm && fast.rpm) out.rpm[i] = fast.rpm[i]
      for (const k of ['slip', 'wheel', 'off'] as const) if (out[k]) out[k][i] = fast[k]?.[i] ?? 0 // cada tramo, con lo que pasó en su vuelta
      out.t[i] = time + fast.t[i] - fast.t[from]
    }
    time = out.t[to]
    from = to
  }
  // lo ganado sobre la mejor vuelta se le quita a su tiempo oficial
  return { ...base, id: OPTIMAL_ID, ms: Math.round(base.ms - (base.profile.t[n - 1] - out.t[n - 1])), profile: out }
}
