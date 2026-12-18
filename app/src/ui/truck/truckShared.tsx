// Piezas comunes de las pantallas de camiones.
import { driven, addMonths, counts, EVENT_LABEL, MODE_LABEL, type Delivery, type Point, type RouteEvent } from '../../truck/logbook'
import { dist, money } from '../../truck/units'
import type { Prefs } from '../../truck/store'
import { resizePhoto } from '../../lib/image'

export function MonthNav({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  return (
    <div class="actions truck-month">
      <button aria-label="Mes anterior" onClick={() => onChange(addMonths(month, -1))}>‹</button>
      <strong>{monthName(month)}</strong>
      <button aria-label="Mes siguiente" onClick={() => onChange(addMonths(month, 1))}>›</button>
      <input type="month" aria-label="Elegir mes" value={month} onChange={(e) => e.currentTarget.value && onChange(e.currentTarget.value)} />
    </div>
  )
}

/** Las entregas en lista; al pulsar una se abre su detalle. */
export function DeliveryList({ rows, prefs, open, year }: { rows: Delivery[]; prefs: Prefs; open: (id: string) => void; year?: boolean }) {
  return (
    <ul class="truck-list truck-group">
      {rows.map((d) => (
        <li key={d.id}>
          <button onClick={() => open(d.id)}>
            <span>
              <b>{d.free ? 'Conducción libre' : route(d)}</b>
              <small>{year ? shortDate(d.date) : `${d.date.slice(8)}/${d.date.slice(5, 7)}`} · {d.cargo || MODE_LABEL[d.mode]} · {d.truck}</small>
            </span>
            <span class="truck-num">
              <b>{dist(driven(d), prefs.units)}</b>
              <small class={counts(d) ? '' : 'bad'}>{d.status === 'cancelado' ? 'Cancelada' : d.category === 'invalida' ? 'No cuenta' : d.free ? 'Sin encargo' : money(d.income, d.game)}</small>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/** El recorrido de una entrega, para guardarlo aparte. */
export const trackJson = (d: Delivery) => ({ fecha: d.date, juego: d.game, origen: d.from, destino: d.to, puntos: d.route, sucesos: d.events ?? [] })

export function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div class="truck-stat">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

/** Avance hacia una meta o un destino: una línea, con lo que significa escrito encima. */
export function Progress({ label, detail, value, max }: { label: string; detail: string; value: number; max: number }) {
  const pct = Math.min(100, Math.max(0, (value / (max || 1)) * 100))
  return (
    <div class="truck-goal">
      <p><span>{label}</span><span>{detail}</span></p>
      <div class="truck-line" role="progressbar" aria-label={`${label}: ${detail}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
        <i style={{ width: `${pct}%` }} />
      </div>
    </div>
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

export function download(name: string, text: string, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** La imagen reducida como texto, para guardarla junto a la empresa o una publicación. */
export async function smallImage(file: File): Promise<string> {
  const { bytes, mime } = await resizePhoto(file, 640)
  return new Promise((ok, fail) => {
    const reader = new FileReader()
    reader.onload = () => ok(String(reader.result))
    reader.onerror = () => fail(new Error('No se pudo leer la imagen.'))
    reader.readAsDataURL(new Blob([bytes], { type: mime }))
  })
}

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

/** Recorridos en el plano de un juego (x hacia el este, z hacia el sur). */
export function RouteMap({ routes, label, events = [], places = [], here, follow }: {
  routes: Point[][]
  label: string
  events?: RouteEvent[]
  places?: { name: string; x: number; z: number }[]
  here?: Point
  follow?: boolean
}) {
  const all: Point[] = [...routes.flat(), ...places.map((p): Point => [p.x, p.z]), ...(here ? [here] : [])]
  if (all.length < 2) return null
  let [x0, z0] = all[0]
  let [x1, z1] = all[0]
  for (const [x, z] of all) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z)
  }
  let w = x1 - x0
  let h = z1 - z0
  if (follow && here) {
    w = h = 12000
    x0 = here[0] - w / 2
    z0 = here[1] - h / 2
  }
  const size = Math.max(w, h, 1)
  const pad = size * 0.06
  return (
    <svg class="truck-map" viewBox={`${x0 - pad} ${z0 - pad} ${w + 2 * pad} ${h + 2 * pad}`} role="img" aria-label={label}>
      {routes.map((r, i) => r.length > 1 && <polyline key={i} points={r.map((p) => p.join(',')).join(' ')} />)}
      {events.map(([x, z, kind], i) => (
        <circle key={`e${i}`} class={kind === 'fine' ? 'truck-ev fine' : 'truck-ev'} cx={x} cy={z} r={size / 110}>
          <title>{EVENT_LABEL[kind]}</title>
        </circle>
      ))}
      {places.map((p) => (
        <g key={p.name}>
          <circle class="truck-city" cx={p.x} cy={p.z} r={size / 180} />
          <text x={p.x + size / 90} y={p.z + size / 120} style={{ fontSize: `${size / 36}px` }}>{p.name}</text>
        </g>
      ))}
      {here && <circle class="truck-here" cx={here[0]} cy={here[1]} r={size / 60} />}
    </svg>
  )
}
