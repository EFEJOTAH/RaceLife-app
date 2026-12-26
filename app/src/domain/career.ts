/** Tu gira: XP, nivel, licencia y cifras. Todo se calcula de las actividades guardadas; no se guarda nada aparte. */
import { career as raceCareer, type Result } from './results'
import { topSpeedKmh } from './speed'
import { stageCircuitIds } from './stages'
import { byUse, totals } from './stats'
import type { Activity, Circuit, LapTrace } from './types'

/** Por kilómetros. La primera pide unas horas; la última, más de mil. */
export const LICENCES = [
  [0, 'Novato'],
  [500, 'Aprendiz'],
  [1500, 'Aficionado'],
  [4000, 'Piloto de club'],
  [8000, 'Piloto'],
  [15000, 'Piloto nacional'],
  [25000, 'Semiprofesional'],
  [40000, 'Piloto internacional'],
  [60000, 'Profesional'],
  [100000, 'Piloto de élite'],
  [160000, 'Leyenda'],
  [250000, 'Mito'],
] as const

/** Lo más destacado para la tarjeta de piloto: mejor vuelta, velocidad máxima y el circuito donde más has rodado. */
export function highlights(activities: Activity[], traces: readonly LapTrace[] = []) {
  let best: { ms: number; circuitId?: string } | undefined
  const used = new Map<string, { km: number; count: number }>()
  for (const a of activities) {
    if (a.circuitId) {
      const u = used.get(a.circuitId) ?? { km: 0, count: 0 }
      used.set(a.circuitId, { km: u.km + (a.distanceKm ?? 0), count: u.count + 1 })
    }
    for (const ms of a.lapTimes ?? []) if (!best || ms < best.ms) best = { ms, circuitId: a.circuitId }
  }
  const top = Math.max(0, ...[...new Set(activities.map((a) => a.vehicleId))].map((id) => topSpeedKmh(id, activities, traces) ?? 0))
  return { best, topKmh: top || undefined, favouriteId: [...used].sort((x, y) => byUse(x[1], y[1]))[0]?.[0] }
}

/** Cada nivel cuesta `step` más que el anterior: step, 3·step, 6·step… Así siempre queda uno por delante y cada uno se gana. */
function levelOf(value: number, step: number) {
  const level = Math.floor((1 + Math.sqrt(1 + (8 * value) / step)) / 2)
  const from = (step * level * (level - 1)) / 2
  return { level, left: (step * level * (level + 1)) / 2 - value, /** parte ya hecha del nivel actual, de 0 a 1 */ progress: (value - from) / (step * level) }
}

/** Veces que bajaste tu mejor vuelta de un coche en un circuito: como mucho una por salida, y la primera no cuenta. */
function recordsBroken(activities: Activity[]): number {
  const best = new Map<string, number>()
  let n = 0
  for (const a of [...activities].sort((x, y) => x.date.localeCompare(y.date) || x.updatedAt - y.updatedAt)) {
    const times = (a.lapTimes ?? []).filter((ms) => ms > 0)
    if (!a.circuitId || !times.length) continue
    const key = `${a.vehicleId}|${a.circuitId}`, now = Math.min(...times), was = best.get(key)
    if (was !== undefined && now < was) n++
    if (was === undefined || now < was) best.set(key, now)
  }
  return n
}

const LEVEL_XP = 2000 // el primer nivel pide un par de buenas tandas; cada uno, 2000 más que el anterior

const count = <T>(list: T[]) => new Set(list).size
const placesIn = (activities: Activity[]) => count(activities.flatMap((a) => (a.circuitId ? [a.circuitId] : [])))

export function career(activities: Activity[], results: Result[] = []) {
  const km = totals(activities).km
  const min = activities.reduce((s, a) => s + (a.durationMin ?? 0), 0)
  const laps = activities.reduce((s, a) => s + (a.lapTimes?.length ?? 0), 0)
  const circuits = placesIn(activities), races = raceCareer(results)
  // de dónde sale la experiencia: lo que ruedas y, además, lo que haces con ello
  const parts = ([
    ['Kilómetros', km, 10], ['Minutos al volante', min, 5], ['Vueltas', laps, 50], ['Días al volante', count(activities.map((a) => a.date)), 50],
    ['Circuitos estrenados', circuits, 250], ['Coches estrenados', count(activities.map((a) => a.vehicleId)), 150], ['Marcas bajadas', recordsBroken(activities), 200],
    ['Carreras acabadas', races.races - races.retired, 300], ['Podios', races.podiums, 500], ['Puestos ganados', Math.max(0, races.gained), 20],
  ] as const).map(([label, n, each]) => ({ label, count: n, each, xp: Math.round(n * each) })).filter((p) => p.xp > 0)
  const xp = parts.reduce((s, p) => s + p.xp, 0)
  const { level, left, progress } = levelOf(xp, LEVEL_XP)
  const i = LICENCES.findLastIndex(([from]) => km >= from), next = LICENCES[i + 1]
  return {
    xp,
    parts,
    level,
    toNext: left,
    progress,
    licence: { name: LICENCES[i][1] as string, index: i, next: next?.[1] as string | undefined, left: next ? next[0] - km : 0 },
    stats: { km, min, laps, circuits },
  }
}

const MEDALS = [[28, 'Diamante'], [18, 'Platino'], [10, 'Oro'], [5, 'Plata'], [1, 'Bronce']] as const
export type Medal = (typeof MEDALS)[number][1]

const CLOSE = 1.02 // una vuelta regular: a menos del 2 % de la mejor de esa tanda

/** Tus especialidades: cada una es un nivel aparte que solo sube con lo suyo. */
export function skills(activities: Activity[], circuits: Circuit[], results: Result[] = []) {
  const stages = stageCircuitIds(circuits)
  const inStage = (a: Activity) => !!a.circuitId && stages.has(a.circuitId)
  const kmOf = (list: Activity[]) => list.reduce((s, a) => s + (a.distanceKm ?? 0), 0)
  const steady = activities.reduce((n, a) => {
    const times = (a.lapTimes ?? []).filter((ms) => ms > 0)
    const best = Math.min(...times)
    return times.length < 2 ? n : n + times.filter((ms) => ms <= best * CLOSE).length
  }, 0)
  const races = raceCareer(results)
  const all = [
    { key: 'circuito', label: 'Circuito', value: kmOf(activities.filter((a) => a.circuitId && !inStage(a))), step: 25, unit: ['km', 'km'], how: 'Kilómetros en circuitos' },
    { key: 'rally', label: 'Rally', value: kmOf(activities.filter(inStage)), step: 5, unit: ['km', 'km'], how: 'Kilómetros en tramos' },
    { key: 'resistencia', label: 'Resistencia', value: activities.reduce((s, a) => s + (a.durationMin ?? 0), 0) / 60, step: 1, unit: ['h', 'h'], how: 'Horas al volante' },
    { key: 'regularidad', label: 'Regularidad', value: steady, step: 8, unit: ['vuelta', 'vueltas'], how: 'Vueltas a menos del 2 % de la mejor de esa salida' },
    { key: 'ritmo', label: 'Ritmo', value: recordsBroken(activities), step: 1, unit: ['marca', 'marcas'], how: 'Salidas en las que bajas tu mejor vuelta' },
    { key: 'carreras', label: 'Carreras', value: races.races - races.retired, step: 2, unit: ['carrera', 'carreras'], how: 'Carreras que llevas hasta la meta' },
    { key: 'explorador', label: 'Explorador', value: placesIn(activities), step: 1, unit: ['sitio', 'sitios'], how: 'Circuitos y tramos distintos' },
    { key: 'garaje', label: 'Versatilidad', value: count(activities.map((a) => a.vehicleId)), step: 1, unit: ['coche', 'coches'], how: 'Coches distintos que has rodado' },
  ] as const
  return all.map(({ step, ...s }) => {
    const l = levelOf(s.value, step), started = s.value > 0
    return { ...s, ...l, level: started ? l.level : 0, medal: started ? (MEDALS.find(([from]) => l.level >= from)![1] as Medal) : undefined }
  })
}
