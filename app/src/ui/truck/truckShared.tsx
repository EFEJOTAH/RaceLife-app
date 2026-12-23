// Piezas comunes de las pantallas de camiones.
import type { ComponentChildren } from 'preact'
import {
  addMonths, CATEGORY_LABEL, driven, MODE_LABEL,
  type Category, type Delivery, type Job, type TruckGame, type TruckMode, type TruckSample,
} from '../../truck/logbook'
import type { totals } from '../../truck/stats'
import { consumption, dist, money, num, type Units } from '../../truck/units'

/** Los juegos que salen en tus entregas guardadas. Elegir, de momento, solo se puede ETS2: ATS está por llegar. */
export const GAMES: readonly TruckGame[] = ['ETS2', 'ATS']
export const MODE_OPTIONS: [TruckMode | '', string][] = [['', 'Todos'], ...(Object.entries(MODE_LABEL) as [TruckMode, string][])]
export const CATEGORY_OPTIONS: [Category | '', string][] = [['', 'Todas'], ...(Object.entries(CATEGORY_LABEL) as [Category, string][])]

/** Lo que enseñan Dashboard y Seguimiento: el camión en directo (o el de ejemplo) y la última entrega. */
export interface View {
  game: TruckGame
  demo: boolean
  sample?: TruckSample
  /** Solo con un encargo en marcha. */
  job?: Job
  last?: Delivery
  truck: string
  units: Units
}

/** Cuánto llevas del viaje, en %. */
export const progress = (job?: Job) => (job && job.info.plannedKm > 0 ? Math.min(100, Math.round((job.km / job.info.plannedKm) * 100)) : 0)

/** El resumen de unas entregas en una línea. */
export const summary = (t: ReturnType<typeof totals>, u: Units) =>
  [`${num(t.count)} ${t.count === 1 ? 'entrega' : 'entregas'}`, dist(t.km, u), `${num(t.tonnes)} t`, t.euros > 0 && money(t.euros, 'ETS2'), t.dollars > 0 && money(t.dollars, 'ATS'), t.l100 > 0 && consumption(t.l100, u)].filter(Boolean).join(', ')

export function MonthNav({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  return (
    <div class="actions truck-month">
      <button type="button" aria-label="Mes anterior" onClick={() => onChange(addMonths(month, -1))}>‹</button>
      <strong>{monthName(month)}</strong>
      <button type="button" aria-label="Mes siguiente" onClick={() => onChange(addMonths(month, 1))}>›</button>
      <input type="month" aria-label="Elegir mes" value={month} onChange={(e) => e.currentTarget.value && onChange(e.currentTarget.value)} />
    </div>
  )
}

const MONTH = (d: string) => new Date(`${d}T12:00`).toLocaleDateString('es-ES', { month: 'short' })

/** Las entregas en una hoja de ruta de papel; al pulsar una se abre su albarán. */
export function DeliveryList({ title, note, rows, units, open }: { title: string; note?: ComponentChildren; rows: Delivery[]; units: Units; open?: (id: string) => void }) {
  const cells = (d: Delivery) => (
    <>
      <time dateTime={d.date}><b>{Number(d.date.slice(8))}</b>{MONTH(d.date)}</time>
      <span class="log-what"><b>{d.free ? 'Conducción libre' : route(d)}</b><small>{[d.cargo || MODE_LABEL[d.mode], d.truck].filter(Boolean).join(', ')}</small></span>
      <b class="log-num">{dist(driven(d), units)}</b>
      {d.status === 'cancelado' ? <span class="tk-stamp">Cancelada</span>
        : d.category === 'invalida' ? <span class="tk-stamp">No cuenta</span>
        : <b class="log-main">{d.free ? 'Sin encargo' : money(d.income, d.game)}</b>}
    </>
  )
  return (
    <section class="sheet log-sheet">
      <header><h2>{title}</h2>{note && <p>{note}</p>}</header>
      <ol>{rows.map((d) => <li key={d.id}>{open ? <button type="button" onClick={() => open(d.id)}>{cells(d)}</button> : <div>{cells(d)}</div>}</li>)}</ol>
    </section>
  )
}

export function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => onChange(e.currentTarget.value as T)}>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  )
}

export const route = (d: { from: string; to: string }) => `${d.from || '?'} → ${d.to || '?'}`
export const monthName = (m: string) => new Date(`${m}-15T12:00`).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })
export const shortDate = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(0, 4)}`

/** Una sola serie en barras; el detalle de cada una sale al pasar por encima. */
export function Bars({ data, label }: { data: { key: string; short: string; value: number; tip: string }[]; label: string }) {
  const max = Math.max(1, ...data.map((d) => d.value))
  const every = Math.ceil(data.length / 12)
  return (
    <ol class="truck-bars" aria-label={label}>
      {data.map((d, i) => (
        <li key={d.key} title={d.tip} aria-label={d.tip}>
          <span class="truck-bar" style={{ height: `${d.value ? Math.max(3, (d.value / max) * 100) : 0}%` }} />
          <small aria-hidden="true">{i % every === 0 ? d.short : ''}</small>
        </li>
      ))}
    </ol>
  )
}
