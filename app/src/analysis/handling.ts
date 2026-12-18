// Cómo se porta el coche en una vuelta: dónde subvira o sobrevira y cuánto agarre usas a cada velocidad.
import { gForces } from './channels'
import type { LapProfile } from './profile'

const G = 9.81
const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]

/**
 * De −100 (sobrevira: la curva se hace con mucho menos volante del normal) a +100 (subvira: hace falta mucho más), en cada punto.
 * Lo «normal» de este coche se aprende de los tramos de la propia vuelta en los que va lejos del límite.
 * Devuelve undefined si la vuelta no tiene volante o no hay curvas suficientes para aprenderlo.
 */
export function balance(p: LapProfile): number[] | undefined {
  if (p.origin) return undefined
  const { lat } = gForces(p)
  const curv = lat.map((g, i) => (p.speed[i] > 30 ? (g * G) / (p.speed[i] / 3.6) ** 2 : 0))
  const gains: number[] = []
  for (let i = 0; i < lat.length; i++) if (Math.abs(lat[i]) > 0.25 && Math.abs(lat[i]) < 0.9 && Math.abs(p.steer[i]) > 0.01) gains.push(p.steer[i] / curv[i])
  if (gains.length < 15) return undefined
  const gain = median(gains)
  if (!Number.isFinite(gain) || gain === 0) return undefined
  return lat.map((g, i) => {
    const want = gain * curv[i]
    if (Math.abs(g) < 0.5 || Math.abs(want) < 0.01) return 0
    const extra = (p.steer[i] * Math.sign(want) - Math.abs(want)) / Math.abs(want)
    // un 15 % arriba o abajo es conducir, no un problema de reglaje
    if (Math.abs(extra) < 0.15) return 0
    return Math.round(Math.max(-1, Math.min(1, extra)) * 100)
  })
}

/** El agarre que llegas a usar (percentil 95 de la G combinada) por franjas de velocidad. */
export function gripBySpeed(p: LapProfile, bin = 20): { kmh: number; g: number }[] {
  const { lat, lon } = gForces(p)
  const bins = new Map<number, number[]>()
  p.speed.forEach((v, i) => {
    const k = Math.floor(v / bin) * bin
    const list = bins.get(k)
    const g = Math.hypot(lat[i], lon[i])
    if (list) list.push(g)
    else bins.set(k, [g])
  })
  return [...bins]
    .filter(([, v]) => v.length >= 4)
    .map(([k, v]) => {
      v.sort((a, b) => a - b)
      return { kmh: k + bin / 2, g: Math.round(v[Math.min(v.length - 1, Math.floor(v.length * 0.95))] * 100) / 100 }
    })
    .sort((a, b) => a.kmh - b.kmh)
}
