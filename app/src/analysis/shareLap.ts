import type { LapProfile } from './profile'
import type { LapTrace } from '../domain/types'

const CHANNELS = ['speed', 'brake', 'gas', 'steer', 'gear', 't', 'x', 'z'] as const

/** El archivo que se le pasa a un amigo: la vuelta sin nada de tu base de datos. */
export function exportLap(t: LapTrace, driver: string): string {
  return JSON.stringify({ racelife: 'vuelta', driver, ms: t.ms, date: t.date, profile: t.profile })
}

/** Lee el archivo de otra persona. Solo pasa lo que se entiende; cualquier otra cosa es un error. */
export function parseLap(text: string): { driver: string; ms: number; date: string; profile: LapProfile } {
  const bad = new Error('Ese archivo no es una vuelta de RaceLife.')
  let d: any
  try {
    d = JSON.parse(text)
  } catch {
    throw bad
  }
  const p = d?.profile
  if (d?.racelife !== 'vuelta' || !(Number.isFinite(d.ms) && d.ms > 0) || !p) throw bad
  const n = Array.isArray(p.t) ? p.t.length : 0
  if (n < 10 || n > 200_000 || !(p.step > 0) || !(p.length > 0)) throw bad
  if (!CHANNELS.every((k) => Array.isArray(p[k]) && p[k].length === n && p[k].every(Number.isFinite))) throw bad
  const profile = { step: p.step, length: p.length, ...Object.fromEntries(CHANNELS.map((k) => [k, p[k]])) } as unknown as LapProfile
  return { driver: String(d.driver || 'Amigo').slice(0, 40), ms: Math.round(d.ms), date: /^\d{4}-\d{2}-\d{2}/.test(d.date) ? String(d.date).slice(0, 10) : new Date().toISOString().slice(0, 10), profile }
}
