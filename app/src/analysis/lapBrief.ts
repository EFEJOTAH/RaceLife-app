// Tu vuelta contada curva a curva (frenada, velocidades, marcha, gas y trazada), en frases, para que el ingeniero pueda hablar de ella.
import { fmtLapTime } from '../domain/lapTime'
import { analyzeLap, detectCorners, type Corner } from './corners'
import type { LapProfile } from './profile'

const MAX_CORNERS = 25

function cornerFacts(p: LapProfile, c: Corner): string {
  const full = p.gas.findIndex((g, i) => i >= c.apex && g >= 0.95)
  const brake = Math.max(0, ...p.brake.slice(c.brakeStart, c.brakeEnd + 1))
  return [
    brake >= 0.1 ? `frena ${Math.round((c.apex - c.brakeStart) * p.step)} m antes del vértice, a ${Math.round(p.speed[c.brakeStart])} km/h con un ${Math.round(brake * 100)} % de freno` : `no frena, levanta ${Math.round((c.apex - c.brakeStart) * p.step)} m antes del vértice`,
    `vértice a ${Math.round(p.speed[c.apex])} km/h${p.gear[c.apex] > 0 ? ` en ${p.gear[c.apex]}ª` : ''}`,
    full >= 0 && full <= c.end + 40 ? `gas a fondo ${Math.round((full - c.apex) * p.step)} m después del vértice` : 'tarda en ir a fondo a la salida',
    `sale a ${Math.round(p.speed[c.end])} km/h`,
  ].join(', ')
}

/** Cuántos metros va la vuelta por dentro (+) o por fuera (−) de la referencia en tres puntos de una curva. */
export function lineOffsets(lap: LapProfile, ref: LapProfile, c: Corner): [number, number, number] | undefined {
  const n = Math.min(lap.x.length, ref.x.length)
  const k = Math.max(2, Math.round(15 / lap.step))
  if (c.apex - k < 0 || c.apex + k >= n) return undefined
  const tangent = (i: number): [number, number] => {
    const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2), dx = ref.x[b] - ref.x[a], dz = ref.z[b] - ref.z[a], h = Math.hypot(dx, dz) || 1
    return [dx / h, dz / h]
  }
  // hacia qué lado gira la curva: el centro de curvatura es «dentro», sea cual sea el sistema de ejes del juego
  const cx = ref.x[c.apex + k] + ref.x[c.apex - k] - 2 * ref.x[c.apex], cz = ref.z[c.apex + k] + ref.z[c.apex - k] - 2 * ref.z[c.apex]
  const [ax, az] = tangent(c.apex)
  const side = Math.sign(ax * cz - az * cx)
  if (!side) return undefined
  const at = (i: number) => {
    let best = i, min = Infinity
    for (let j = Math.max(0, i - 12); j < Math.min(n, i + 13); j++) {
      const d = (ref.x[j] - lap.x[i]) ** 2 + (ref.z[j] - lap.z[i]) ** 2
      if (d < min) { min = d; best = j }
    }
    const [tx, tz] = tangent(best)
    return side * (tx * (lap.z[i] - ref.z[best]) - tz * (lap.x[i] - ref.x[best]))
  }
  return [at(Math.min(n - 1, c.brakeStart)), at(c.apex), at(Math.min(n - 1, c.end))]
}

function lineText(o: [number, number, number] | undefined): string {
  if (!o) return ''
  const say = (where: string, m: number) => (Math.abs(m) < 1 ? `${where} igual` : `${where} ${Math.abs(m).toFixed(1)} m más por ${m > 0 ? 'dentro' : 'fuera'}`)
  return `Trazada frente a la referencia: ${say('entrada', o[0])}, ${say('vértice', o[1])}, ${say('salida', o[2])}.`
}

export function lapBrief(lap: { ms: number; profile: LapProfile }, ref: { ms: number; profile: LapProfile } | undefined, where: string): string {
  const p = lap.profile
  const corners = detectCorners(p)
  const insights = ref ? analyzeLap(p, ref.profile).corners : []
  const head = `Su última vuelta guardada (${where}): ${fmtLapTime(lap.ms)}, ${Math.round(p.length)} m, punta ${Math.round(Math.max(...p.speed))} km/h.` +
    (ref ? ` Se compara con otra suya de ${fmtLapTime(ref.ms)}: ${lap.ms > ref.ms ? 'esta es' : 'esta es la mejor, por'} ${(Math.abs(lap.ms - ref.ms) / 1000).toFixed(2)} s${lap.ms > ref.ms ? ' más lenta' : ''}.` : ' No tiene otra vuelta aquí con la que compararla.')
  // en un circuito muy largo no cabe todo: se cuentan las curvas donde más se juega
  let shown = corners
  if (corners.length > MAX_CORNERS) {
    const loss = new Map(insights.map((i) => [i.n, Math.abs(i.lossMs)]))
    shown = [...corners].sort((a, b) => (loss.get(b.n) ?? 0) - (loss.get(a.n) ?? 0)).slice(0, MAX_CORNERS).sort((a, b) => a.n - b.n)
  }
  const lines = shown.map((c) => {
    const i = insights.find((x) => x.n === c.n)
    const vs = ref && i?.ref ? ` En la referencia: frena ${Math.round(i.ref.apexM - i.ref.brakeStartM)} m antes del vértice, vértice a ${Math.round(i.ref.apexSpeed)} km/h, salida a ${Math.round(i.ref.exitSpeed)} km/h. ${i.lossMs > 0 ? 'Pierde' : 'Gana'} ${(Math.abs(i.lossMs) / 1000).toFixed(2)} s. ${lineText(lineOffsets(p, ref.profile, c))} ${i.tips.join(' ')}` : ''
    return `Curva ${c.n}: ${cornerFacts(p, c)}.${vs}`
  })
  const worst = insights.filter((i) => i.lossMs > 50).sort((a, b) => b.lossMs - a.lossMs).slice(0, 2)
  const first = worst.length ? [`Por orden, donde más tiene que ganar: ${worst.map((i) => `curva ${i.n} (${(i.lossMs / 1000).toFixed(2)} s)`).join(' y luego ')}.`] : []
  return [head, ...lines, ...first].join('\n')
}
