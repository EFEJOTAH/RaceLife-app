import { db } from '../db/db'
import { normalizeCountry } from '../domain/countries'

export type Gender = 'm' | 'f'
export const GENDERS: { id: Gender; label: string }[] = [{ id: 'm', label: 'Hombre' }, { id: 'f', label: 'Mujer' }]

export interface Profile {
  name?: string
  photo?: { mime: string; bytes: ArrayBuffer }
  /** Año de nacimiento: se pregunta la edad y se guarda el año, así la edad no se queda vieja. */
  born?: number
  /** Fecha de nacimiento («2001-04-23»): con ella la edad se calcula sola y es exacta. `born` se saca de aquí. */
  birth?: string
  gender?: Gender
  /** Nacionalidad: código ISO de 2 letras («ES»). */
  country?: string
}

export const MIN_AGE = 5
export const MAX_AGE = 99
const thisYear = () => new Date().getFullYear()
/** Año de nacimiento a partir de la edad que dices (puede ir un año corto si aún no es tu cumpleaños). */
export const bornFromAge = (age: number): number => thisYear() - age
export const ageOf = (born: number): number => thisYear() - born
const validBorn = (v: unknown) => Number.isInteger(v) && ageOf(v as number) >= MIN_AGE && ageOf(v as number) <= MAX_AGE
/** Edad exacta (en años cumplidos) a partir de la fecha de nacimiento; undefined si la fecha no es válida. */
export function ageFromBirth(birth: string, now = new Date()): number | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birth)
  if (!m) return undefined
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const date = new Date(y, mo - 1, d)
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return undefined
  let age = now.getFullYear() - y
  if (now.getMonth() < mo - 1 || (now.getMonth() === mo - 1 && now.getDate() < d)) age--
  return age
}
const validBirth = (v: unknown) => typeof v === 'string' && (ageFromBirth(v) ?? -1) >= MIN_AGE && (ageFromBirth(v) ?? 200) <= MAX_AGE
const validGender = (v: unknown) => GENDERS.some((g) => g.id === v)

export const MAX_PROFILE_NAME = 60
/** La foto de perfil ya viene reducida (ver lib/image.ts); este tope frena lo que venga de fuera. */
export const MAX_PROFILE_PHOTO_BYTES = 1024 * 1024

const KEY = 'profile'
const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Errores de un perfil, en español; vacío si es válido. */
export function validateProfile(p: unknown): string[] {
  if (!isRec(p)) return ['El perfil no es válido.']
  const errors: string[] = []
  if (p.name !== undefined && (typeof p.name !== 'string' || p.name.trim().length > MAX_PROFILE_NAME)) {
    errors.push(`El nombre debe ser un texto de hasta ${MAX_PROFILE_NAME} caracteres.`)
  }
  if (p.birth !== undefined && !validBirth(p.birth)) errors.push(`La fecha de nacimiento no es válida: la edad debe estar entre ${MIN_AGE} y ${MAX_AGE} años.`)
  if (p.born !== undefined && !validBorn(p.born)) errors.push(`La edad debe estar entre ${MIN_AGE} y ${MAX_AGE} años.`)
  if (p.gender !== undefined && !validGender(p.gender)) errors.push('El género no es válido.')
  if (p.country !== undefined && !normalizeCountry(p.country)) errors.push('La nacionalidad no es válida.')
  if (p.photo !== undefined) {
    const ph = p.photo
    if (!isRec(ph) || typeof ph.mime !== 'string' || !ph.mime.startsWith('image/') || !(ph.bytes instanceof ArrayBuffer)) {
      errors.push('La foto no es válida.')
    } else if (ph.bytes.byteLength === 0 || ph.bytes.byteLength > MAX_PROFILE_PHOTO_BYTES) {
      errors.push('La foto está vacía o pesa más de 1 MB.')
    }
  }
  return errors
}

/** Lo que se guarda: nombre recortado y sin claves vacías ni datos que no valen. */
function clean(p: Profile): Profile {
  const name = p.name?.trim()
  const country = normalizeCountry(p.country)
  return {
    ...(name ? { name } : {}),
    ...(p.photo ? { photo: p.photo } : {}),
    ...(validBirth(p.birth) ? { birth: p.birth, born: Number(p.birth!.slice(0, 4)) } : validBorn(p.born) ? { born: p.born } : {}),
    ...(validGender(p.gender) ? { gender: p.gender } : {}),
    ...(country ? { country } : {}),
  }
}
const isEmpty = (c: Profile) => Object.keys(c).length === 0

export async function getProfile(): Promise<Profile> {
  const row = await db.meta.get(KEY)
  return isRec(row?.value) ? clean(row!.value as Profile) : {}
}

export async function saveProfile(p: Profile): Promise<void> {
  const errors = validateProfile(p)
  if (errors.length) throw new Error(errors[0])
  const c = clean(p)
  if (isEmpty(c)) await db.meta.delete(KEY)
  else await db.meta.put({ key: KEY, value: c })
}

// ---- Copia de seguridad: el perfil viaja dentro de data.json (la foto, en base64).

export interface ProfileJson {
  name?: string
  photo?: { mime: string; data: string }
  born?: number
  birth?: string
  gender?: Gender
  country?: string
}

function toBase64(buf: ArrayBuffer): string {
  const u8 = new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000))
  return btoa(s)
}

export function profileToJson(p: Profile): ProfileJson | undefined {
  const c = clean(p)
  if (isEmpty(c)) return undefined
  const { photo, ...rest } = c
  return { ...rest, ...(photo ? { photo: { mime: photo.mime, data: toBase64(photo.bytes) } } : {}) }
}

/** Lee el perfil de una copia. Si algo no es válido lanza un Error con el motivo. */
export function profileFromJson(json: unknown): Profile {
  if (!isRec(json)) throw new Error('El perfil de la copia no es válido.')
  const out: Profile = {}
  if (json.name !== undefined) {
    if (typeof json.name !== 'string') throw new Error('El nombre del perfil no es válido.')
    out.name = json.name
  }
  for (const k of ['born', 'birth', 'gender', 'country'] as const) if (json[k] !== undefined) (out as Record<string, unknown>)[k] = json[k]
  if (json.photo !== undefined) {
    const ph = json.photo
    if (!isRec(ph) || typeof ph.mime !== 'string' || typeof ph.data !== 'string') throw new Error('La foto del perfil no es válida.')
    // base64 pesa 4/3 del original: un texto mayor que el tope se rechaza sin decodificarlo
    if (ph.data.length > Math.ceil((MAX_PROFILE_PHOTO_BYTES * 4) / 3) + 8) throw new Error('La foto del perfil pesa más de 1 MB.')
    let raw: string
    try {
      raw = atob(ph.data)
    } catch {
      throw new Error('La foto del perfil está dañada.')
    }
    const u8 = Uint8Array.from(raw, (c) => c.charCodeAt(0))
    out.photo = { mime: ph.mime, bytes: u8.buffer as ArrayBuffer }
  }
  const errors = validateProfile(out)
  if (errors.length) throw new Error(errors[0])
  return clean(out)
}

/** ¿Hay que enseñar la pantalla de bienvenida que pregunta el nombre? Solo si falta y no se ha pospuesto. */
export const needsWelcome = (profile: Profile, skipped: boolean): boolean => !profile.name && !skipped
