// Cómo conduce el piloto, sacado de una vuelta: uso de gas y freno, trail braking, suavidad con el gas y el volante, marchas y revoluciones.
import { detectCorners } from './corners'
import type { LapProfile } from './profile'

const pct = (v: number) => `${Math.round(v * 100)} %`

export function styleBrief(p: LapProfile): string {
  const n = p.speed.length
  if (n < 20 || p.origin) return ''
  // cada punto pesa lo que se tarda en pasar por él
  const w = p.t.map((t, i) => (i ? Math.max(0, t - p.t[i - 1]) : 0))
  const total = w.reduce((a, b) => a + b, 0) || 1
  const share = (f: (i: number) => boolean) => w.reduce((s, x, i) => s + (f(i) ? x : 0), 0) / total
  const full = share((i) => p.gas[i] >= 0.95), brake = share((i) => p.brake[i] >= 0.1), coast = share((i) => p.gas[i] < 0.05 && p.brake[i] < 0.05)
  const lines = [`Uso del coche en la vuelta: ${pct(full)} del tiempo a gas a fondo, ${pct(brake)} frenando, ${pct(coast)} sin gas ni freno y ${pct(Math.max(0, 1 - full - brake - coast))} con gas parcial.`]
  if (coast > 0.08) lines.push('Va bastante tiempo sin gas ni freno: son transiciones lentas, sobra rodar sin pisar nada.')

  const maxSteer = Math.max(...p.steer.map(Math.abs)) || 1
  const corners = detectCorners(p)
  let braked = 0, trail = 0, hard = 0, abrupt = 0, gaps: number[] = [], fixes = 0, releases: number[] = []
  for (const c of corners) {
    const peak = Math.max(0, ...p.brake.slice(c.brakeStart, c.brakeEnd + 1))
    const sMax = Math.max(0.01, ...p.steer.slice(c.brakeStart, c.end + 1).map(Math.abs))
    if (peak >= 0.3) {
      braked++
      let turn = c.brakeStart
      while (turn < c.apex && Math.abs(p.steer[turn]) < sMax * 0.3) turn++
      if (p.brake[turn] >= 0.1) trail++
      let top = c.brakeStart
      for (let i = c.brakeStart; i <= c.brakeEnd; i++) if (p.brake[i] > p.brake[top]) top = i
      releases.push((c.brakeEnd - top) * p.step)
      if (peak >= 0.9) hard++
    }
    // gas: dónde empieza a volver, y si lo hace de golpe con el volante girado
    let g = c.brakeEnd
    while (g < c.end && p.gas[g] < 0.1) g++
    gaps.push((g - c.brakeEnd) * p.step)
    for (let i = Math.max(1, g); i < Math.min(n, c.end + 1); i++) if (p.gas[i] - p.gas[i - 1] >= 0.5 && Math.abs(p.steer[i]) >= sMax * 0.3) { abrupt++; break }
    // volante: cuántas veces cambia de sentido de verdad después del vértice (correcciones), sin contar el ruido
    const thr = maxSteer * 0.1
    let dir = 0, ext = p.steer[c.apex]
    for (let i = c.apex + 1; i < Math.min(n, c.end + 4); i++) {
      const v = p.steer[i]
      if (dir === 0) { if (v - ext >= thr) { dir = 1; ext = v } else if (ext - v >= thr) { dir = -1; ext = v } }
      else if (dir === 1) { if (v > ext) ext = v; else if (ext - v >= thr) { dir = -1; ext = v; fixes++ } }
      else if (v < ext) ext = v
      else if (v - ext >= thr) { dir = 1; ext = v; fixes++ }
    }
  }
  if (braked) {
    const rel = releases.reduce((a, b) => a + b, 0) / releases.length
    lines.push(`Frenada: llega a freno fuerte (más del 90 %) en ${hard} de ${braked} curvas con frenada. Arrastra el freno hasta empezar a girar (trail braking) en ${trail} de ${braked}${trail < braked / 2 ? ': suelta el freno casi siempre antes de girar y pierde la rotación del coche' : ''}. Suelta el freno de media en ${Math.round(rel)} m desde el máximo${rel < 15 ? ', bastante brusco' : rel > 45 ? ', muy progresivo' : ''}.`)
  }
  if (corners.length) {
    const gap = gaps.reduce((a, b) => a + b, 0) / gaps.length
    lines.push(`Salida: entre soltar el freno y volver al gas pasan de media ${Math.round(gap)} m${gap > 25 ? ' (mucho tiempo sin pisar nada)' : ''}. Da el gas de golpe con el volante girado en ${abrupt} de ${corners.length} curvas${abrupt > corners.length / 3 ? ': eso hace patinar el eje trasero' : ''}. Corrige el volante a media curva ${(fixes / corners.length).toFixed(1)} veces por curva${fixes / corners.length > 1.5 ? ': conduce nervioso' : ''}.`)
  }
  const shifts = p.gear.filter((g, i) => i && g !== p.gear[i - 1] && g > 0 && p.gear[i - 1] > 0).length
  const top = Math.max(...p.gear)
  lines.push(`Marchas: ${shifts} cambios en la vuelta y ${pct(share((i) => p.gear[i] === top))} del tiempo en ${top}ª.`)
  if (p.rpm) {
    const peak = Math.max(...p.rpm)
    lines.push(`Motor: pico de ${Math.round(peak)} rpm; ${pct(share((i) => p.rpm![i] >= peak * 0.97))} del tiempo pegado al corte${share((i) => p.rpm![i] >= peak * 0.97) > 0.06 ? ': se queda en el limitador, cambia antes' : ''}.`)
  }
  lines.push(`Velocidades: punta ${Math.round(Math.max(...p.speed))} km/h, mínima ${Math.round(Math.min(...p.speed))} km/h, media ${Math.round(p.length / (total / 1000) * 3.6)} km/h.`)
  return lines.join('\n')
}
