import { categoryKey, categoryLabel } from './taxonomy'
import { KIND_LABEL, type Activity, type Circuit, type Vehicle } from './types'

export interface Share {
  label: string
  count: number
  /** Porcentaje entero 0–100. */
  pct: number
}

/** Porcentaje redondeado; 0 si el total es 0. */
export const percent = (part: number, total: number): number => (total > 0 ? Math.round((part / total) * 100) : 0)

const byCountThenLabel = (a: Share, b: Share) => b.count - a.count || a.label.localeCompare(b.label, 'es')

/** Cuenta valores (agrupados por `key`) y los reparte sobre `total`. */
function shares(entries: Array<{ key: string; label: string }>, total: number, top: number): Share[] {
  const map = new Map<string, Share>()
  for (const { key, label } of entries) {
    const s = map.get(key) ?? { label, count: 0, pct: 0 }
    s.count++
    map.set(key, s)
  }
  return [...map.values()]
    .map((s) => ({ ...s, pct: percent(s.count, total) }))
    .sort(byCountThenLabel)
    .slice(0, top)
}

/** Reparto del garaje por categoría (la escrita o la antigua, da igual), con «Sin categoría» para las vacías. */
export function categoryShare(vehicles: Vehicle[], top = 3): Share[] {
  return shares(
    vehicles.map((v) => {
      const label = categoryLabel(v.category) || 'Sin categoría'
      return { key: categoryKey(v.category) || 'sin-categoria', label }
    }),
    vehicles.length,
    top,
  )
}

/** Vehículos por simulador, sobre los vehículos que tienen alguno (uno con varios cuenta en cada uno). */
export function simulatorShare(vehicles: Vehicle[], top = 4): Share[] {
  const withSims = vehicles.filter((v) => (v.simulators ?? []).length > 0)
  const entries = withSims.flatMap((v) =>
    [...new Map((v.simulators ?? []).map((s) => [categoryKey(s), s])).entries()].map(([key, label]) => ({ key, label })),
  )
  return shares(entries, withSims.length, top)
}

/** Reparto de actividades por tipo (carretera, circuito, simulador terrestre). */
export function kindShare(acts: Activity[]): Share[] {
  return shares(acts.map((a) => ({ key: a.kind, label: KIND_LABEL[a.kind] })), acts.length, 5)
}

/** Circuitos en los que has rodado sobre el total de circuitos guardados. */
export function circuitCoverage(circuits: Circuit[], acts: Activity[]): { driven: number; total: number; pct: number } {
  const known = new Set(circuits.map((c) => c.id))
  const driven = new Set(acts.map((a) => a.circuitId).filter((id): id is string => !!id && known.has(id))).size
  return { driven, total: circuits.length, pct: percent(driven, circuits.length) }
}

/** Vueltas con tiempo apuntado. */
export const lapCount = (acts: Activity[]): number => acts.reduce((s, a) => s + (a.lapTimes?.length ?? 0), 0)

/** El último mes de la serie frente al mejor mes (anillo de «progreso»). */
export function progressVsBest(months: Array<{ km: number }>): { pct: number; best: number; current: number } {
  const best = Math.max(0, ...months.map((m) => m.km))
  const current = months.length ? months[months.length - 1].km : 0
  return { pct: percent(current, best), best, current }
}

const KM_PER_LEVEL = 500

/** Nivel de piloto: uno por cada 500 km recorridos, y cuánto llevas dentro del nivel actual. */
export function pilotLevel(km: number): { level: number; into: number; size: number; pct: number } {
  const safe = Number.isFinite(km) && km > 0 ? km : 0
  const into = Math.round(safe % KM_PER_LEVEL)
  return { level: Math.floor(safe / KM_PER_LEVEL) + 1, into, size: KM_PER_LEVEL, pct: percent(into, KM_PER_LEVEL) }
}

/** De los circuitos en los que has rodado, cuántos tienen tiempos de vuelta apuntados. */
export function circuitsWithTimes(circuits: Circuit[], acts: Activity[]): { withTimes: number; driven: number; pct: number } {
  const known = new Set(circuits.map((c) => c.id))
  const driven = new Set<string>()
  const timed = new Set<string>()
  for (const a of acts) {
    if (!a.circuitId || !known.has(a.circuitId)) continue
    driven.add(a.circuitId)
    if (a.lapTimes?.length) timed.add(a.circuitId)
  }
  return { withTimes: timed.size, driven: driven.size, pct: percent(timed.size, driven.size) }
}
