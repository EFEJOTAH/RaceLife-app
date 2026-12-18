// Cómo pasaste cada curva la última vez, por circuito y coche: así el coach ya te conoce al volver otro día.
import type { Attempt } from '../analysis/liveCoach'

const KEY = 'racelife.coach.memory'
const MAX = 40 // combinaciones de circuito y coche que se guardan

function all(): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

const valid = (a: unknown): a is Attempt =>
  !!a && typeof a === 'object' && ['maxBrake', 'minKmh', 'lossMs'].every((k) => Number.isFinite((a as Record<string, unknown>)[k]))

export function loadMemory(combo: string): Map<number, Attempt> {
  const rows = all()[combo]
  if (!Array.isArray(rows)) return new Map()
  return new Map(rows.filter((r): r is [number, Attempt] => Array.isArray(r) && Number.isInteger(r[0]) && valid(r[1])))
}

const NOTES = 'racelife.coach.notes'
function allNotes(): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(NOTES) ?? '{}')
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** Tus referencias visuales por curva («el cartel de 100»), por circuito y coche. */
export function loadNotes(combo: string): Map<number, string> {
  const rows = allNotes()[combo]
  if (!Array.isArray(rows)) return new Map()
  return new Map(rows.filter((r): r is [number, string] => Array.isArray(r) && Number.isInteger(r[0]) && typeof r[1] === 'string'))
}

export function saveNotes(combo: string, notes: Map<number, string>): void {
  try {
    localStorage.setItem(NOTES, JSON.stringify({ ...allNotes(), [combo]: [...notes] }))
  } catch {
    // sin almacenamiento: duran hasta cerrar la app
  }
}

export function saveMemory(combo: string, memory: Map<number, Attempt>): void {
  if (!memory.size) return
  const store = all()
  delete store[combo] // se vuelve a meter al final: se tiran primero las que hace más que no usas
  store[combo] = [...memory]
  const keep = Object.entries(store).slice(-MAX)
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(keep)))
  } catch {
    // sin almacenamiento: lo aprendido dura hasta cerrar la app
  }
}
