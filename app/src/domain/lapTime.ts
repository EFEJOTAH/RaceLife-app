const HMS = /^(\d+):([0-5]\d):([0-5]\d)(?:[.,](\d{1,3}))?$/ // h:mm:ss[.mmm]
const MS = /^(\d+):([0-5]?\d)(?:[.,](\d{1,3}))?$/ //          m:ss[.mmm]
const S = /^(\d+)(?:[.,](\d{1,3}))?$/ //                      s[.mmm]

const fraction = (digits?: string) => (digits ? Number(digits.padEnd(3, '0')) : 0)

/**
 * Tiempo escrito por el usuario → milisegundos.
 * Vacío = sin dato (undefined). Lo que no sea un tiempo válido, o sea ≤ 0, da NaN: la validación lo rechaza
 * en vez de guardar un tiempo inventado.
 */
export function parseLapTime(input: string): number | undefined {
  const s = input.trim()
  if (s === '') return undefined
  let ms: number
  let m: RegExpExecArray | null
  if ((m = HMS.exec(s))) ms = (Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000 + fraction(m[4])
  else if ((m = MS.exec(s))) ms = (Number(m[1]) * 60 + Number(m[2])) * 1000 + fraction(m[3])
  else if ((m = S.exec(s))) ms = Number(m[1]) * 1000 + fraction(m[2])
  else return NaN
  return ms > 0 ? ms : NaN
}

/**
 * Filas de texto del formulario → tiempos en ms. Las filas vacías se ignoran; una fila no válida da un error
 * con su número de vuelta (contando las vacías, como se ven en pantalla) y no aporta tiempo.
 */
export function parseLapRows(rows: string[]): { times: number[]; errors: string[] } {
  const times: number[] = []
  const errors: string[] = []
  rows.forEach((row, i) => {
    const ms = parseLapTime(row)
    if (ms === undefined) return
    if (Number.isNaN(ms)) {
      errors.push(`El tiempo de la vuelta ${i + 1} no es válido (usa m:ss.mmm o segundos, p. ej. 1:21.456 u 81,456).`)
    }
    else times.push(ms)
  })
  return { times, errors }
}

const pad = (n: number, width: number) => String(n).padStart(width, '0')

/** La mejor de unas vueltas, o undefined si no hay ninguna. */
export const bestLap = (times?: number[]): number | undefined => (times?.length ? Math.min(...times) : undefined)

/** Milisegundos → `m:ss.mmm` (o `h:mm:ss.mmm` a partir de una hora). */
export function fmtLapTime(ms: number): string {
  const total = Math.round(ms)
  const h = Math.floor(total / 3_600_000)
  const m = Math.floor(total / 60_000) % 60
  const sec = Math.floor(total / 1000) % 60
  const milli = total % 1000
  return h > 0 ? `${h}:${pad(m, 2)}:${pad(sec, 2)}.${pad(milli, 3)}` : `${m}:${pad(sec, 2)}.${pad(milli, 3)}`
}

/** Lo que se sabe de cada vuelta (sectores, consumo) tras editar los tiempos a mano: la que sigue igual lo conserva; una nueva o corregida lleva `none`. */
function keepPerLap<T>(before: number[] = [], known: T[] | undefined, times: number[], none: T): T[] {
  const left = before.map((ms, i) => ({ ms, what: known?.[i] ?? none }))
  return times.map((ms) => {
    const i = left.findIndex((l) => l.ms === ms)
    return i < 0 ? none : left.splice(i, 1)[0].what
  })
}
/** Sin ninguno, undefined. */
export function keepSectors(before: { lapTimes?: number[]; sectors?: number[][] } | undefined, times: number[]): number[][] | undefined {
  const kept = keepPerLap(before?.lapTimes, before?.sectors, times, [])
  return kept.some((s) => s.length) ? kept : undefined
}
export function keepFuel(before: { lapTimes?: number[]; lapFuel?: number[] } | undefined, times: number[]): number[] | undefined {
  const kept = keepPerLap(before?.lapTimes, before?.lapFuel, times, 0)
  return kept.some(Boolean) ? kept : undefined
}

/** Un sector: por debajo del minuto, solo segundos («42.007»), como en los cronometrajes. */
export const fmtSector = (ms: number): string => (ms <= 0 ? '—' : ms < 60_000 ? (ms / 1000).toFixed(3) : fmtLapTime(ms))
