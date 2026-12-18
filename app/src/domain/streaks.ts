import type { Activity } from './types'

export interface StreakStats {
  /** Vueltas con tiempo, en total. */
  totalLaps: number
  /** Racha actual de días seguidos con actividad (cuenta si el último fue hoy o ayer). */
  currentStreak: number
  bestStreak: number
  /** Tiempo que has bajado en total: por cada coche y circuito, tu primera mejor vuelta menos la mejor de ahora. */
  timeSavedMs: number
}

const dayNumber = (iso: string) => Math.floor(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86_400_000)

/** Rachas, vueltas totales y tiempo ganado (la «Streaks & Stats» de Delta). `today` es AAAA-MM-DD. */
export function streakStats(acts: Activity[], today: string): StreakStats {
  const days = [...new Set(acts.map((a) => dayNumber(a.date)))].sort((a, b) => a - b)
  let best = 0
  let run = 0
  let prev = -Infinity
  for (const d of days) {
    run = d === prev + 1 ? run + 1 : 1
    best = Math.max(best, run)
    prev = d
  }
  const last = days[days.length - 1]
  const now = dayNumber(today)
  const current = last !== undefined && now - last <= 1 ? run : 0

  // por coche y circuito: la mejor vuelta de la primera actividad con tiempos frente a la mejor de todas
  const groups = new Map<string, Activity[]>()
  for (const a of acts) {
    if (!a.lapTimes?.length || !a.circuitId) continue
    const key = `${a.vehicleId}|${a.circuitId}`
    groups.set(key, [...(groups.get(key) ?? []), a])
  }
  let saved = 0
  for (const list of groups.values()) {
    const sorted = [...list].sort((x, y) => x.date.localeCompare(y.date) || x.updatedAt - y.updatedAt)
    const first = Math.min(...sorted[0].lapTimes!)
    const now2 = Math.min(...sorted.flatMap((x) => x.lapTimes!))
    if (now2 < first) saved += first - now2
  }
  return { totalLaps: acts.reduce((s, a) => s + (a.lapTimes?.length ?? 0), 0), currentStreak: current, bestStreak: best, timeSavedMs: saved }
}
