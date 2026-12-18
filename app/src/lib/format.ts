const nf = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 })

export const fmtKm = (n: number) => `${nf.format(n)} km`
export const fmtHours = (n: number) => `${nf.format(n)} h`

const nf3 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 })
/** Longitud de un circuito: hasta 3 decimales (5,793 km). */
export const fmtLength = (km?: number) => (km === undefined ? '—' : `${nf3.format(km)} km`)

/** Redondea el total a minutos enteros ANTES de repartirlo: 119,6 min es 2 h, no «1 h 60 min». */
export function splitMinutes(min: number): { hours: number; minutes: number } {
  const total = Math.round(min)
  return { hours: Math.floor(total / 60), minutes: total % 60 }
}

export function fmtDuration(min?: number): string {
  if (min === undefined) return '—'
  const { hours: h, minutes: m } = splitMinutes(min)
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}

/** 'AAAA-MM-DD' → 'DD/MM/AAAA' */
export const fmtDate = (iso: string) => iso.split('-').reverse().join('/')

/** Número escrito por el usuario: acepta coma o punto. Vacío = sin dato; texto no numérico = NaN (la validación lo rechaza). */
export function parseNum(s: string): number | undefined {
  const t = s.trim().replace(',', '.')
  return t === '' ? undefined : Number(t)
}

/** Horas y minutos escritos en el formulario → minutos. Vacío = sin dato; texto no numérico = NaN. */
export function toMinutes(hours: string, minutes: string): number | undefined {
  if (hours.trim() === '' && minutes.trim() === '') return undefined
  return Number(hours.trim() || 0) * 60 + Number(minutes.trim() || 0)
}
