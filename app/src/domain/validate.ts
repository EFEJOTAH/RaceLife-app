import { normalizeCountry } from './countries'
import {
  ACTIVITY_KINDS, CIRCUIT_KINDS, VEHICLE_TYPES,
  type Activity, type Circuit, type Vehicle,
} from './types'

const MAX_LAP_TIMES = 500
const MAX_LAP_MS = 86_400_000 // 24 h
const MAX_NAME = 120
const MAX_LABEL = 60 // categoría, subcategoría y cada simulador
const MAX_SIMULATORS = 10
const MAX_TRACE_POINTS = 2000

export class ValidationError extends Error {
  messages: string[]
  constructor(messages: string[]) {
    super(messages.join(' · '))
    this.name = 'ValidationError'
    this.messages = messages
  }
}

type Rec = Record<string, unknown>
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)
const nonEmpty = (v: unknown) => typeof v === 'string' && v.trim() !== ''
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function optionalNonNegative(r: Rec, key: string, label: string, errors: string[], integer = false) {
  const v = r[key]
  if (v === undefined) return
  if (!isNum(v) || v < 0 || (integer && !Number.isInteger(v))) {
    errors.push(`${label} debe ser un número ${integer ? 'entero ' : ''}mayor o igual que 0.`)
  }
}

/** Texto libre opcional: si está, no puede ser vacío ni pasar de 60 caracteres. */
function optionalLabel(r: Rec, key: string, label: string, errors: string[]) {
  const v = r[key]
  if (v === undefined) return
  if (!nonEmpty(v) || (v as string).trim().length > MAX_LABEL) errors.push(`${label} debe ser un texto de 1 a ${MAX_LABEL} caracteres.`)
}

function optionalString(r: Rec, key: string, label: string, errors: string[]) {
  if (r[key] !== undefined && typeof r[key] !== 'string') errors.push(`${label} debe ser texto.`)
}

/** Copia solo las claves conocidas que tienen valor: lo que venga de fuera no se cuela en la base. */
function pick<T extends object>(source: T, keys: readonly (keyof T)[]): T {
  const allowed = new Set<string>(keys as readonly string[])
  const out: Record<string, unknown> = {}
  // Se recorre el origen para conservar el orden original de las claves.
  for (const [k, v] of Object.entries(source)) if (allowed.has(k) && v !== undefined) out[k] = v
  return out as T
}

function isRealDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return false
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const dt = new Date(Date.UTC(y, mo - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d
}

export function validateVehicle(v: unknown): string[] {
  if (!isRec(v)) return ['El vehículo no es válido.']
  const errors: string[] = []
  if (!nonEmpty(v.make)) errors.push('La marca es obligatoria.')
  if (!nonEmpty(v.model)) errors.push('El modelo es obligatorio.')
  optionalLabel(v, 'category', 'La categoría', errors)
  optionalLabel(v, 'subcategory', 'La subcategoría', errors)
  if (v.country !== undefined && normalizeCountry(v.country) === undefined) errors.push('El país debe ser un código de 2 letras (por ejemplo IT).')
  if (v.photoCredit !== undefined && (!nonEmpty(v.photoCredit) || (v.photoCredit as string).length > 200)) errors.push('El crédito de la foto debe ser un texto de hasta 200 caracteres.')
  if (v.simulators !== undefined) {
    const s = v.simulators
    if (!Array.isArray(s) || s.length > MAX_SIMULATORS || !s.every((x) => nonEmpty(x) && (x as string).trim().length <= MAX_LABEL)) {
      errors.push(`Los simuladores deben ser una lista de hasta ${MAX_SIMULATORS} nombres de 1 a ${MAX_LABEL} caracteres.`)
    }
  }
  if (!(VEHICLE_TYPES as readonly unknown[]).includes(v.type)) errors.push('El tipo (real o virtual) no es válido.')
  if (v.year !== undefined) {
    const max = new Date().getFullYear() + 1
    if (!isNum(v.year) || !Number.isInteger(v.year) || v.year < 1886 || v.year > max) {
      errors.push(`El año debe estar entre 1886 y ${max}.`)
    }
  }
  optionalNonNegative(v, 'powerHp', 'La potencia', errors)
  optionalString(v, 'version', 'La versión', errors)
  optionalString(v, 'plate', 'La matrícula', errors)
  optionalString(v, 'notes', 'Las notas', errors)
  optionalString(v, 'photoId', 'La foto', errors)
  optionalString(v, 'keyPhotoId', 'La foto de la llave', errors)
  return errors
}

export function validateActivity(a: unknown): string[] {
  if (!isRec(a)) return ['La actividad no es válida.']
  const errors: string[] = []
  if (!nonEmpty(a.vehicleId)) errors.push('Hay que elegir un vehículo.')
  if (typeof a.date !== 'string' || !isRealDate(a.date)) errors.push('La fecha no es válida (AAAA-MM-DD).')
  if (!(ACTIVITY_KINDS as readonly unknown[]).includes(a.kind)) errors.push('El tipo de actividad no es válido.')
  optionalNonNegative(a, 'distanceKm', 'La distancia', errors)
  optionalNonNegative(a, 'durationMin', 'La duración', errors)
  optionalNonNegative(a, 'laps', 'Las vueltas', errors, true)
  if (a.maxKmh !== undefined && !(isNum(a.maxKmh) && a.maxKmh >= 0 && a.maxKmh <= 1500)) errors.push('La velocidad máxima debe estar entre 0 y 1500 km/h.')
  optionalString(a, 'notes', 'Las notas', errors)
  optionalLabel(a, 'name', 'El nombre de la tanda', errors)
  optionalLabel(a, 'simulator', 'El simulador', errors)
  if (a.circuitId !== undefined && !nonEmpty(a.circuitId)) errors.push('El circuito no es válido.')
  if (a.lapTimes !== undefined) {
    const t = a.lapTimes
    if (!Array.isArray(t) || t.length < 1 || t.length > MAX_LAP_TIMES) {
      errors.push(`Los tiempos de vuelta deben ser entre 1 y ${MAX_LAP_TIMES}.`)
    } else {
      if (!t.every((x) => isNum(x) && Number.isInteger(x) && x >= 1 && x <= MAX_LAP_MS)) {
        errors.push('Cada tiempo de vuelta debe estar entre 1 ms y 24 h.')
      }
      if (a.laps !== t.length) errors.push('Las vueltas deben coincidir con el número de tiempos.')
    }
  }
  if (a.sectors !== undefined) {
    const s = a.sectors
    const laps = Array.isArray(a.lapTimes) ? a.lapTimes.length : -1
    if (!Array.isArray(s) || s.length !== laps) errors.push('Los sectores deben ir en el mismo orden y número que los tiempos de vuelta.')
    else if (!s.every((lap) => Array.isArray(lap) && lap.length <= 12 && lap.every((x) => isNum(x) && Number.isInteger(x) && x >= 1 && x <= MAX_LAP_MS))) {
      errors.push('Cada tiempo de sector debe estar entre 1 ms y 24 h.')
    }
  }
  if (a.lapFuel !== undefined) {
    const laps = Array.isArray(a.lapTimes) ? a.lapTimes.length : -1
    if (!Array.isArray(a.lapFuel) || a.lapFuel.length !== laps || !a.lapFuel.every((x) => isNum(x) && x >= 0 && x <= 100)) errors.push('El consumo de cada vuelta debe ir en el mismo orden que los tiempos y estar entre 0 y 100 litros.')
  }
  if (a.fuelPerLap !== undefined && !(isNum(a.fuelPerLap) && a.fuelPerLap > 0 && a.fuelPerLap <= 100)) errors.push('El consumo por vuelta debe estar entre 0 y 100 litros.')
  return errors
}

const isPoint = (p: unknown) =>
  Array.isArray(p) && p.length === 2 && isNum(p[0]) && isNum(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180

export function validateCircuit(c: unknown): string[] {
  if (!isRec(c)) return ['El circuito no es válido.']
  const errors: string[] = []
  if (!nonEmpty(c.name)) errors.push('El nombre es obligatorio.')
  else if ((c.name as string).trim().length > MAX_NAME) errors.push(`El nombre no puede pasar de ${MAX_NAME} caracteres.`)
  if (!(CIRCUIT_KINDS as readonly unknown[]).includes(c.kind)) errors.push('El tipo (circuito, tramo o carretera) no es válido.')
  optionalNonNegative(c, 'lengthKm', 'La longitud', errors)
  optionalString(c, 'country', 'El país', errors)
  optionalString(c, 'sim', 'El simulador', errors)
  optionalString(c, 'notes', 'Las notas', errors)
  if (c.trace !== undefined) {
    const t = c.trace
    if (!Array.isArray(t) || t.length < 2 || t.length > MAX_TRACE_POINTS || !t.every(isPoint)) {
      errors.push('El trazado no es válido.')
    }
  }
  optionalString(c, 'imageId', 'La imagen', errors)
  if (c.countryCode !== undefined && !(typeof c.countryCode === 'string' && /^[A-Z]{2}$/.test(c.countryCode))) errors.push('El código de país no es válido.')
  if (c.traceSource !== undefined && c.traceSource !== 'osm' && c.traceSource !== 'ai' && c.traceSource !== 'manual' && c.traceSource !== 'telemetry') errors.push('El origen del trazado no es válido.')
  return errors
}

const VEHICLE_KEYS = [
  'id', 'make', 'model', 'year', 'version', 'category', 'subcategory', 'simulators', 'country', 'photoCredit', 'type', 'powerHp', 'plate', 'notes', 'photoId', 'keyPhotoId', 'updatedAt',
] as const satisfies readonly (keyof Vehicle)[]
const ACTIVITY_KEYS = [
  'id', 'vehicleId', 'date', 'kind', 'name', 'distanceKm', 'durationMin', 'laps', 'maxKmh', 'notes', 'circuitId', 'simulator', 'lapTimes', 'sectors', 'lapFuel', 'fuelPerLap', 'updatedAt',
] as const satisfies readonly (keyof Activity)[]
const CIRCUIT_KEYS = [
  'id', 'name', 'kind', 'country', 'countryCode', 'lengthKm', 'sim', 'notes', 'trace', 'traceSource', 'imageId', 'updatedAt',
] as const satisfies readonly (keyof Circuit)[]

export const sanitizeVehicle = (v: Vehicle): Vehicle => pick(v, VEHICLE_KEYS)
export const sanitizeActivity = (a: Activity): Activity => pick(a, ACTIVITY_KEYS)
export const sanitizeCircuit = (c: Circuit): Circuit => pick(c, CIRCUIT_KEYS)
