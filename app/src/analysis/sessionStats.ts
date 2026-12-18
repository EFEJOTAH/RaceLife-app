// Resumen de tus sesiones de conducción a partir de las vueltas guardadas.
import type { LapTrace } from '../domain/types'

export interface SessionStats {
  id: string
  at: number
  circuitId: string
  vehicleId: string
  laps: LapTrace[]
  /** vueltas lanzadas: las que sirven para medias y regularidad */
  valid: LapTrace[]
  best?: LapTrace
  /** suma de tus mejores tercios de vuelta */
  optimalMs?: number
  meanMs?: number
  /** desviación típica de las vueltas válidas, en ms */
  spreadMs?: number
  drivenMs: number
}

const FLYING_KMH = 50

function thirds(t: LapTrace): [number, number, number] {
  const last = t.profile.t.length - 1
  const a = t.profile.t[Math.round(last / 3)], b = t.profile.t[Math.round((last * 2) / 3)]
  return [a, b - a, t.ms - b]
}

/** Una sesión por actividad, coche y circuito, de la más reciente a la más antigua. */
export function sessionsOf(traces: LapTrace[]): SessionStats[] {
  const groups = new Map<string, LapTrace[]>()
  for (const t of traces) {
    if (t.driver || t.profile.t.length < 3) continue
    const id = `${t.activityId}|${t.circuitId}|${t.vehicleId}`
    const g = groups.get(id)
    if (g) g.push(t)
    else groups.set(id, [t])
  }
  return [...groups]
    .map(([id, laps]): SessionStats => {
      laps.sort((a, b) => a.at - b.at)
      const valid = laps.filter((t) => t.profile.speed[0] >= FLYING_KMH)
      const best = valid.reduce<LapTrace | undefined>((m, t) => (!m || t.ms < m.ms ? t : m), undefined)
      const mean = valid.length > 1 ? valid.reduce((s, t) => s + t.ms, 0) / valid.length : undefined
      // solo se mezclan tercios de vueltas igual de largas: un atajo daría una óptima imposible
      const same = best ? valid.filter((t) => Math.abs(t.profile.length - best.profile.length) < best.profile.length * 0.02) : []
      const parts = same.map(thirds)
      return {
        id, laps, valid, best,
        at: laps[laps.length - 1].at,
        circuitId: laps[0].circuitId,
        vehicleId: laps[0].vehicleId,
        optimalMs: parts.length > 1 ? Math.round([0, 1, 2].reduce((s, k) => s + Math.min(...parts.map((p) => p[k])), 0)) : undefined,
        meanMs: mean === undefined ? undefined : Math.round(mean),
        spreadMs: mean === undefined ? undefined : Math.round(Math.sqrt(valid.reduce((s, t) => s + (t.ms - mean) ** 2, 0) / valid.length)),
        drivenMs: laps.reduce((s, t) => s + t.ms, 0),
      }
    })
    .sort((a, b) => b.at - a.at)
}

/** Qué ha ido bien, en qué trabajar y qué intentar la próxima vez. */
export function review(s: SessionStats, fmt: (ms: number) => string): { good: string[]; work: string[]; next: string } {
  const good: string[] = [], work: string[] = []
  if (!s.best) return { good, work: ['Todavía no hay ninguna vuelta lanzada entera en esta sesión.'], next: 'Encadena dos o tres vueltas sin parar para poder compararlas.' }
  const first = s.valid[0]
  if (s.valid.length > 1 && s.best.id !== first.id) good.push(`Has bajado de ${fmt(first.ms)} a ${fmt(s.best.ms)} dentro de la sesión.`)
  else good.push(`Tu mejor vuelta ha sido ${fmt(s.best.ms)}.`)
  if (s.spreadMs !== undefined) {
    if (s.spreadMs <= s.best.ms * 0.006) good.push(`Has sido muy regular: tus vueltas varían ±${(s.spreadMs / 1000).toFixed(2)} s.`)
    else work.push(`Tus vueltas varían ±${(s.spreadMs / 1000).toFixed(2)} s. Antes de ir más rápido, repite la misma vuelta.`)
  } else work.push('Con una sola vuelta válida no se puede medir tu regularidad.')
  const out = s.laps.length - s.valid.length
  if (out) work.push(out === 1 ? 'Una vuelta no cuenta: empezó parada o a medias.' : `${out} vueltas no cuentan: empezaron paradas o a medias.`)
  const gap = s.optimalMs === undefined ? 0 : s.best.ms - s.optimalMs
  const next = gap > 200 ? `Juntando tus mejores partes harías ${fmt(s.optimalMs!)}. Tienes ${(gap / 1000).toFixed(1)} s sin aprender nada nuevo.` : `Intenta bajar de ${fmt(s.best.ms)}.`
  return { good, work, next }
}
