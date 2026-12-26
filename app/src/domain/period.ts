// Periodos de Estadísticas: qué días abarca cada uno, el de antes para compararse, y lo rodado día a día. Sin pantalla ni base de datos.
import { stagesIn } from './stages'
import { bucketKey } from './stats'
import type { Activity } from './types'

export type Span = 'week' | 'month' | 'year' | 'all' | 'range'
export interface Period { span: Span; from: string; to: string }
export type Metric = 'km' | 'hours' | 'count' | 'laps'

const DAY = 86_400_000
const num = (iso: string) => Date.parse(`${iso}T00:00Z`) / DAY
const iso = (n: number) => new Date(n * DAY).toISOString().slice(0, 10)
export const addDays = (date: string, n: number) => iso(num(date) + n)
export const dayCount = (p: Period) => num(p.to) - num(p.from) + 1
export const daysOf = (p: Period) => Array.from({ length: dayCount(p) }, (_, i) => addDays(p.from, i))
export const inPeriod = (p: Period) => (a: { date: string }) => a.date >= p.from && a.date <= p.to

/** La semana (de lunes a domingo), el mes o el año en que cae un día. */
export function periodAt(date: string, span: 'week' | 'month' | 'year'): Period {
  if (span === 'week') { const from = bucketKey(date, 'week'); return { span, from, to: addDays(from, 6) } }
  const [y, m] = date.split('-').map(Number)
  if (span === 'year') return { span, from: `${y}-01-01`, to: `${y}-12-31` }
  return { span, from: `${date.slice(0, 7)}-01`, to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) }
}

/** El periodo de justo antes; con unas fechas puestas a mano, los mismos días hacia atrás. De «todo» no hay otro. */
export function before(p: Period): Period | undefined {
  if (p.span === 'all') return undefined
  if (p.span === 'range') return { span: 'range', from: addDays(p.from, -dayCount(p)), to: addDays(p.from, -1) }
  return periodAt(addDays(p.from, -1), p.span)
}

export const measure = (a: Activity, metric: Metric, stageIds: ReadonlySet<string>): number =>
  metric === 'km' ? (a.distanceKm ?? 0)
    : metric === 'hours' ? (a.durationMin ?? 0) / 60
      : metric === 'count' ? 1
        : a.circuitId && stageIds.has(a.circuitId) ? stagesIn(a) : (a.laps ?? a.lapTimes?.length ?? 0)

/** Lo que se lleva acumulado al acabar cada día del periodo. */
export function running(acts: Activity[], p: Period, value: (a: Activity) => number): number[] {
  const out = new Array<number>(dayCount(p)).fill(0), first = num(p.from)
  for (const a of acts) { const i = num(a.date) - first; if (i >= 0 && i < out.length) out[i] += value(a) }
  for (let i = 1; i < out.length; i++) out[i] += out[i - 1]
  return out
}

/** Un coche en un circuito: su mejor vuelta de cada día que salió, y cuánto ha bajado en el periodo. */
export interface Progress {
  key: string
  circuitId: string
  vehicleId: string
  /** la mejor vuelta de cada día, en orden, hasta el final del periodo */
  days: { date: string; ms: number }[]
  /** la mejor del periodo */
  best: number
  /** lo que ha bajado: frente al récord de antes o, si es nuevo, frente a su primer día. En negativo, lo que le faltó para el récord. */
  gain: number
}

/** Solo cuenta quien ha salido al menos dos días: con uno no hay nada que comparar. Lo que más ha bajado, primero. */
export function progress(acts: Activity[], p: Period): Progress[] {
  const groups = new Map<string, Map<string, number>>()
  for (const a of acts) {
    const times = (a.lapTimes ?? []).filter((ms) => ms > 0)
    if (!a.circuitId || !times.length || a.date > p.to) continue
    const key = `${a.circuitId}|${a.vehicleId}`, days = groups.get(key) ?? new Map<string, number>()
    days.set(a.date, Math.min(days.get(a.date) ?? Infinity, ...times))
    groups.set(key, days)
  }
  return [...groups].flatMap(([key, map]) => {
    const days = [...map].map(([date, ms]) => ({ date, ms })).sort((a, b) => (a.date < b.date ? -1 : 1))
    const now = days.filter(inPeriod(p)), old = days.filter((d) => d.date < p.from)
    if (!now.length || days.length < 2) return []
    const best = Math.min(...now.map((d) => d.ms)), from = old.length ? Math.min(...old.map((d) => d.ms)) : now[0].ms
    const [circuitId, vehicleId] = key.split('|')
    return [{ key, circuitId, vehicleId, days, best, gain: from - best }]
  }).sort((a, b) => b.gain - a.gain)
}
