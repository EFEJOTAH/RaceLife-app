// Lo que el coach recuerda de cada circuito y coche al volver otro día: cómo pasaste cada curva y tus referencias visuales.
import type { Attempt } from '../analysis/liveCoach'
import { putRecord, readRecord } from '../lib/store'

const KEY = 'racelife.coach.memory'
const NOTES = 'racelife.coach.notes'
const MAX = 40 // combinaciones de circuito y coche que se guardan

/** Las filas [curva, dato] que valen de lo guardado con esa clave. */
function rowsOf<T>(key: string, combo: string, valid: (v: unknown) => v is T): Map<number, T> {
  const rows = readRecord<unknown>(key)[combo]
  return new Map(Array.isArray(rows) ? rows.filter((r): r is [number, T] => Array.isArray(r) && Number.isInteger(r[0]) && valid(r[1])) : [])
}

const isAttempt = (a: unknown): a is Attempt =>
  !!a && typeof a === 'object' && ['maxBrake', 'minKmh', 'lossMs'].every((k) => Number.isFinite((a as Record<string, unknown>)[k]))
const isText = (v: unknown): v is string => typeof v === 'string'

/** Cómo pasaste cada curva la última vez. */
export const loadMemory = (combo: string): Map<number, Attempt> => rowsOf(KEY, combo, isAttempt)
export function saveMemory(combo: string, memory: Map<number, Attempt>): void {
  if (memory.size) putRecord(KEY, combo, [...memory], MAX)
}

/** Tus referencias visuales por curva («el cartel de 100»). */
export const loadNotes = (combo: string): Map<number, string> => rowsOf(NOTES, combo, isText)
export const saveNotes = (combo: string, notes: Map<number, string>): void => putRecord(NOTES, combo, [...notes], MAX)
