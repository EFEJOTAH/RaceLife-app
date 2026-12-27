// La sesión entera en frases, para que el ingeniero hable de regularidad, de tu vuelta ideal y de en qué curvas eres irregular.
import { fmtLapTime } from '../domain/lapTime'
import { detectCorners } from './corners'
import type { LapProfile } from './profile'

type Lap = { ms: number; profile: LapProfile; lap?: number }

const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length
const std = (a: number[]) => {
  const m = mean(a)
  return Math.sqrt(mean(a.map((v) => (v - m) ** 2)))
}
const s2 = (ms: number) => (Math.abs(ms) / 1000).toFixed(2)

/** Vueltas lanzadas: la de salida de boxes empieza parada y no cuenta. Si no hay ninguna, todas. */
export function flying(laps: Lap[]): Lap[] {
  const ok = laps.filter((l) => !l.profile.origin && l.profile.speed[0] >= 50)
  return ok.length ? ok : laps.filter((l) => !l.profile.origin)
}

export function sessionBrief(all: Lap[]): string {
  const flown = flying(all)
  // una vuelta con error, tráfico o de otra tanda no es tu ritmo: falsea la media y la regularidad
  const fastest = Math.min(...flown.map((l) => l.ms))
  const laps = flown.filter((l) => l.ms <= fastest * 1.1)
  const dropped = flown.length - laps.length
  if (laps.length < 2) return laps.length ? `Solo hay una vuelta válida en esta sesión (${fmtLapTime(laps[0].ms)}): no se puede hablar de regularidad ni de vuelta ideal.` : ''
  const times = laps.map((l) => l.ms)
  const best = laps.reduce((a, b) => (b.ms < a.ms ? b : a))
  const out: string[] = []
  const half = Math.floor(laps.length / 2)
  const byTime = [...laps].sort((a, b) => (a.lap ?? 0) - (b.lap ?? 0))
  const trend = laps.length >= 4 ? mean(byTime.slice(-half).map((l) => l.ms)) - mean(byTime.slice(0, half).map((l) => l.ms)) : undefined
  out.push(
    `Sesión: ${laps.length} vueltas a ritmo${dropped ? ` (${dropped} ${dropped === 1 ? 'vuelta más lenta' : 'vueltas más lentas'} de un 10 % no cuenta)` : ''}, mejor ${fmtLapTime(best.ms)}${best.lap ? ` (vuelta ${best.lap})` : ''}, media ${fmtLapTime(Math.round(mean(times)))}, dispersión de ±${(std(times) / 1000).toFixed(2)} s, la peor a ${s2(Math.max(...times) - best.ms)} s de la mejor.` +
      (trend === undefined ? '' : Math.abs(trend) < 150 ? ' El ritmo se mantiene estable.' : trend < 0 ? ` Va mejorando: las últimas vueltas son ${s2(trend)} s más rápidas que las primeras.` : ` Se cae: las últimas vueltas son ${s2(trend)} s más lentas que las primeras.`),
  )

  // vuelta ideal: de cada tramo (de una frenada a la siguiente) el mejor paso de todas las vueltas
  const corners = detectCorners(best.profile)
  if (corners.length) {
    const cuts = [0, ...corners.map((c) => c.brakeStart)]
    const seg = (l: Lap, k: number) => {
      const last = l.profile.t.length - 1
      const a = Math.min(last, cuts[k]), b = k + 1 < cuts.length ? Math.min(last, cuts[k + 1]) : last
      return l.profile.t[b] - l.profile.t[a]
    }
    const rows = cuts.map((_, k) => {
      const mine = seg(best, k)
      const top = laps.reduce((a, l) => (seg(l, k) < seg(a, k) ? l : a))
      return { k, gain: mine - seg(top, k), from: top.lap }
    })
    const ideal = best.ms - rows.reduce((s, r) => s + r.gain, 0)
    const worst = rows.filter((r) => r.gain >= 40).sort((a, b) => b.gain - a.gain).slice(0, 3)
    out.push(
      `Vuelta ideal juntando lo mejor de cada tramo: ${fmtLapTime(Math.round(ideal))}, a ${s2(best.ms - ideal)} s de tu mejor vuelta.` +
        (worst.length ? ` Donde tu mejor vuelta deja más: ${worst.map((r) => `${r.k ? `la zona de la curva ${r.k}` : 'la recta de meta'} (${s2(r.gain)} s${r.from ? `, la hiciste mejor en la vuelta ${r.from}` : ''})`).join(', ')}.` : ' Tu mejor vuelta ya es casi todo lo mejor que has hecho en cada tramo.'),
    )

    // regularidad curva a curva: cuánto cambia la frenada y la velocidad de vértice de una vuelta a otra
    const rough = corners.map((c) => {
      const at = (l: Lap, i: number) => Math.min(l.profile.speed.length - 1, i)
      const apex = laps.map((l) => Math.min(...l.profile.speed.slice(Math.max(0, c.apex - 2), at(l, c.apex) + 3)))
      const brake = laps.map((l) => {
        const i = l.profile.brake.findIndex((b, j) => j >= Math.max(0, c.brakeStart - 20) && j <= c.apex && b >= 0.1)
        return i < 0 ? NaN : i * l.profile.step
      }).filter(Number.isFinite)
      return { n: c.n, apex: std(apex), brake: brake.length > 2 ? std(brake) : 0 }
    }).filter((r) => r.apex >= 2 || r.brake >= 6).sort((a, b) => b.apex + b.brake / 3 - (a.apex + a.brake / 3)).slice(0, 3)
    out.push(rough.length ? `Curvas donde eres menos regular: ${rough.map((r) => `curva ${r.n} (vértice ±${r.apex.toFixed(1)} km/h, punto de frenada ±${Math.round(r.brake)} m)`).join(', ')}.` : 'Eres regular en todas las curvas: la frenada y el vértice casi no cambian de una vuelta a otra.')
  }
  return out.join('\n')
}

/** Todas las vueltas de la sesión, también las que no valen, para que el ingeniero y la pantalla cuenten lo mismo. */
export function lapList(times: number[], traced: boolean[]): string {
  if (!times.length) return ''
  const valid = times.filter((_, i) => traced[i])
  const best = valid.length ? Math.min(...valid) : undefined
  const rows = times.map((ms, i) => {
    const note = !traced[i] ? 'sin telemetría guardada: vuelta de salida o incompleta, no cuenta' : ms === best ? 'la mejor' : best ? `a ${s2(ms - best)} s de la mejor` : ''
    return `vuelta ${i + 1}: ${fmtLapTime(ms)}${note ? ` (${note})` : ''}`
  })
  return `Todas las vueltas de esta sesión: ${rows.join('; ')}.`
}

/** Cada curva en cada vuelta: velocidad de vértice y metro de frenada, para ver qué cambia de una a otra. */
export function cornerTable(all: Lap[], maxLaps = 5, maxCorners = 20): string {
  const laps = flying(all).sort((a, b) => (a.lap ?? 0) - (b.lap ?? 0)).slice(-maxLaps)
  if (laps.length < 2) return ''
  const best = laps.reduce((a, b) => (b.ms < a.ms ? b : a))
  const corners = detectCorners(best.profile).slice(0, maxCorners)
  if (!corners.length) return ''
  const names = laps.map((l, i) => l.lap ?? i + 1).join(', ')
  const rows = corners.map((c) => {
    const apex = laps.map((l) => Math.round(Math.min(...l.profile.speed.slice(Math.max(0, c.apex - 2), c.apex + 3))))
    const brake = laps.map((l) => {
      const i = l.profile.brake.findIndex((b, j) => j >= Math.max(0, c.brakeStart - 20) && j <= c.apex && b >= 0.1)
      return i < 0 ? '—' : String(Math.round((c.apex - i) * l.profile.step))
    })
    return `curva ${c.n}: vértice ${apex.join('/')} km/h, frena ${brake.join('/')} m antes`
  })
  return `Curva a curva en cada vuelta (vueltas ${names}, en ese orden):\n${rows.join('\n')}`
}
