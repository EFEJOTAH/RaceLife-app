// El libro de ruta en una hoja de cálculo.
import { CATEGORY_LABEL, driven, MODE_LABEL, type Delivery } from './logbook'

export const CSV_FIELDS: [string, (d: Delivery) => string | number][] = [
  ['Fecha', (d) => d.date], ['Juego', (d) => d.game], ['Modo', (d) => MODE_LABEL[d.mode]], ['Estado', (d) => d.status], ['Categoría', (d) => CATEGORY_LABEL[d.category]],
  ['Origen', (d) => d.from], ['Empresa de origen', (d) => d.fromCompany], ['Destino', (d) => d.to], ['Empresa de destino', (d) => d.toCompany],
  ['Carga', (d) => d.cargo], ['Peso (kg)', (d) => Math.round(d.massKg)], ['Distancia (km)', (d) => d.km.toFixed(1)], ['Prevista (km)', (d) => d.plannedKm],
  ['Conducida (km)', (d) => driven(d).toFixed(1)], ['Ingresos', (d) => d.income], ['XP', (d) => d.xp], ['Penalización', (d) => d.penalty],
  ['Daño de carga (%)', (d) => (d.cargoDamage * 100).toFixed(1)], ['Daño del camión (%)', (d) => (d.truckDamage * 100).toFixed(1)],
  ['Velocidad máxima', (d) => Math.round(d.topKmh)], ['Velocidad media', (d) => Math.round(d.avgKmh ?? 0)], ['Combustible (l)', (d) => d.fuelL.toFixed(1)],
  ['Multas', (d) => d.fines], ['Peajes', (d) => d.tolls], ['Minutos', (d) => Math.round(d.minutes)], ['Camión', (d) => d.truck], ['Matrícula', (d) => d.plate], ['Nota', (d) => d.note],
]

/** CSV para Excel en español: punto y coma (o lo que elijas), coma decimal y marca de UTF-8. `skip` son las columnas que no quieres. */
export function toCsv(list: Delivery[], sep = ';', skip: string[] = []): string {
  const fields = CSV_FIELDS.filter(([h]) => !skip.includes(h))
  const cell = (v: string | number) => {
    let s = String(v)
    // con la coma como separador, los decimales se quedan con punto
    if (sep !== ',' && /^-?\d+\.\d+$/.test(s)) s = s.replace('.', ',')
    // un texto del juego o una nota que empiece por «=» no debe ejecutarse como fórmula
    if (/^[=+@\t\r]|^-(?![\d.,]+$)/.test(s)) s = `'${s}`
    return s.includes(sep) || /["\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const rows = [fields.map(([h]) => h), ...list.map((d) => fields.map(([, f]) => f(d)))]
  return '﻿' + rows.map((r) => r.map(cell).join(sep)).join('\r\n')
}
