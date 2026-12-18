// Lee volantes, pedales y botoneras tal como se anuncian ellos (descriptor HID, por WebHID). La API de mandos del
// navegador se queda en 32 botones; una base de volante anuncia hasta 128 y el número es el mismo que ven los juegos.

/** Lo que usamos de un elemento del descriptor de WebHID. */
export interface HidItem {
  isConstant?: boolean
  isArray?: boolean
  isRange?: boolean
  usages?: number[]
  usageMinimum?: number
  usageMaximum?: number
  reportSize?: number
  reportCount?: number
  logicalMinimum?: number
  logicalMaximum?: number
}
export interface HidCollection {
  usagePage?: number
  usage?: number
  inputReports?: { reportId?: number; items?: HidItem[] }[]
}

export interface Field {
  report: number
  kind: 'button' | 'axis' | 'hat'
  /** número del botón, o nombre único del eje («X», «Deslizador 2»…) */
  id: string
  bit: number
  size: number
  min: number
  max: number
}

const DESKTOP: Record<number, string> = { 0x30: 'X', 0x31: 'Y', 0x32: 'Z', 0x33: 'Rx', 0x34: 'Ry', 0x35: 'Rz', 0x36: 'Deslizador', 0x37: 'Dial', 0x38: 'Rueda' }
const SIMULATION: Record<number, string> = { 0xba: 'Timón', 0xbb: 'Gas', 0xc4: 'Acelerador', 0xc5: 'Freno', 0xc6: 'Embrague', 0xc7: 'Cambio', 0xc8: 'Dirección' }

/** ¿Es un aparato de conducir? Joystick, mando, multieje o controles de simulación. Teclados y ratones no. */
export const isController = (collections: HidCollection[]): boolean =>
  collections.some((c) => (c.usagePage === 1 && [4, 5, 8].includes(c.usage ?? 0)) || c.usagePage === 2)

/** Dónde está cada botón y cada eje dentro de los informes del aparato. */
export function layout(collections: HidCollection[]): Field[] {
  const fields: Field[] = []
  const offsets = new Map<number, number>()
  const seen = new Map<string, number>()
  for (const report of collections.flatMap((c) => c.inputReports ?? [])) {
    const reportId = report.reportId ?? 0
    let bit = offsets.get(reportId) ?? 0
    for (const item of report.items ?? []) {
      const size = item.reportSize ?? 0
      for (let i = 0; i < (item.reportCount ?? 0); i++, bit += size) {
        if (item.isConstant || item.isArray || !size || size > 32) continue
        const usage = item.isRange
          ? Math.min((item.usageMinimum ?? 0) + i, item.usageMaximum ?? 0)
          : item.usages?.[Math.min(i, item.usages.length - 1)]
        if (!usage) continue
        const page = usage >>> 16
        const code = usage & 0xffff
        const min = item.logicalMinimum ?? 0
        // muchos aparatos declaran 0…-1 queriendo decir «todo el rango del campo»
        const max = (item.logicalMaximum ?? 0) > min ? item.logicalMaximum! : 2 ** size - 1
        const base = { report: reportId, bit, size, min, max }
        if (page === 9 && code > 0) fields.push({ ...base, kind: 'button', id: String(code) })
        else if (page === 1 && code === 0x39) fields.push({ ...base, kind: 'hat', id: 'Cruceta' })
        else {
          const name = page === 1 ? DESKTOP[code] : page === 2 ? SIMULATION[code] : undefined
          if (!name) continue
          const n = (seen.get(name) ?? 0) + 1
          seen.set(name, n)
          fields.push({ ...base, kind: 'axis', id: n > 1 ? `${name} ${n}` : name })
        }
      }
    }
    offsets.set(reportId, bit)
  }
  return fields
}

function raw(data: DataView, f: Field): number {
  let v = 0
  for (let k = 0; k < f.size; k++) {
    const at = f.bit + k
    if (at >> 3 >= data.byteLength) break
    v += ((data.getUint8(at >> 3) >> (at & 7)) & 1) * 2 ** k
  }
  return f.min < 0 && v >= 2 ** (f.size - 1) ? v - 2 ** f.size : v
}

/** Valores que trae un informe: botón 0/1, eje de 0 a 1, cruceta 0–7 (0 arriba, en el sentido del reloj) o -1 suelta. */
export function readReport(fields: Field[], reportId: number, data: DataView): [Field, number][] {
  return fields
    .filter((f) => f.report === reportId)
    .map((f): [Field, number] => {
      const v = raw(data, f)
      if (f.kind === 'button') return [f, v ? 1 : 0]
      if (f.kind === 'hat') return [f, v >= f.min && v <= f.max ? v - f.min : -1]
      return [f, Math.min(1, Math.max(0, (v - f.min) / (f.max - f.min)))]
    })
}
