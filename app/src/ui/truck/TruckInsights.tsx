// Tres tarjetas nuevas del dashboard: rendimiento (lo que ganas y gastas por km y hora), la semana con tu racha y el próximo hito.
import { addDays, awards, counts, driven, totals, type Delivery, type TruckGame } from '../../truck/logbook'
import { dist, money, num, speed } from '../../truck/units'
import type { Prefs } from '../../truck/store'

/** Días seguidos con alguna entrega hasta hoy (si hoy aún no has conducido, cuenta desde ayer). */
export function streakDays(list: Delivery[], today: string): number {
  const days = new Set(list.filter(counts).map((d) => d.date))
  let day = days.has(today) ? today : addDays(today, -1)
  let n = 0
  while (days.has(day)) { n++; day = addDays(day, -1) }
  return n
}

/** Kilómetros de cada uno de los últimos 7 días, de hace 6 días a hoy. */
export function lastWeek(list: Delivery[], today: string): { day: string; km: number }[] {
  const ok = list.filter(counts)
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(today, i - 6)
    return { day, km: ok.filter((d) => d.date === day).reduce((s, d) => s + driven(d), 0) }
  })
}

/** Porcentaje de entregas sin multas ni daños en la carga. */
export function cleanRate(list: Delivery[]): number | undefined {
  const done = list.filter((d) => d.status === 'entregado' && !d.free)
  return done.length ? Math.round((done.filter((d) => d.fines === 0 && d.cargoDamage <= 0.01).length / done.length) * 100) : undefined
}

export function Performance({ rows, game, prefs }: { rows: Delivery[]; game: TruckGame; prefs: Prefs }) {
  const t = totals(rows)
  const income = game === 'ETS2' ? t.euros : t.dollars
  const clean = cleanRate(rows)
  const items: [string, string][] = [
    ['Ganas por km', t.km ? money(Math.round((income / t.km) * 100) / 100, game) : '—'],
    ['Ganas por hora', t.hours ? money(Math.round(income / t.hours), game) : '—'],
    ['Consumo', t.l100 ? `${num(t.l100, 1)} l/100 km` : '—'],
    ['Velocidad media', t.avgKmh ? speed(t.avgKmh, prefs.units) : '—'],
    ['Km por entrega', t.avgKm ? dist(t.avgKm, prefs.units) : '—'],
    ['Entregas limpias', clean === undefined ? '—' : `${clean} %`],
  ]
  return (
    <section class="td-card td-perf">
      <h3>Rendimiento</h3>
      <dl>{items.map(([k, v]) => <div key={k}><dd>{v}</dd><dt>{k}</dt></div>)}</dl>
      {t.fineCount > 0 && <p class="td-muted">{t.fineCount} {t.fineCount === 1 ? 'multa' : 'multas'} en total: {money(t.fines, game)}.</p>}
    </section>
  )
}

export function Week({ rows, today, prefs }: { rows: Delivery[]; today: string; prefs: Prefs }) {
  const days = lastWeek(rows, today)
  const max = Math.max(...days.map((d) => d.km), 1)
  const streak = streakDays(rows, today)
  const total = days.reduce((s, d) => s + d.km, 0)
  return (
    <section class="td-card td-week">
      <h3>Tu semana</h3>
      <p class="td-big">{dist(total, prefs.units)}<small>{streak > 0 ? `racha de ${streak} ${streak === 1 ? 'día' : 'días'}` : 'sin racha todavía'}</small></p>
      <div class="td-bars" role="img" aria-label={days.map((d) => `${d.day}: ${dist(d.km, prefs.units)}`).join(', ')}>
        {days.map((d) => (
          <span key={d.day} class={d.day === today ? 'now' : ''}>
            <i style={{ height: `${Math.max(4, (d.km / max) * 100)}%` }} class={d.km ? 'on' : ''} />
            <small>{new Date(`${d.day}T12:00`).toLocaleDateString('es', { weekday: 'narrow' })}</small>
          </span>
        ))}
      </div>
    </section>
  )
}

export function Milestone({ rows }: { rows: Delivery[] }) {
  const t = totals(rows)
  const list = awards(t.km, t.count)
  const next = list.filter((a) => !a.done).sort((a, b) => b.pct - a.pct)[0]
  const done = list.filter((a) => a.done).length
  const r = 42
  const c = 2 * Math.PI * r
  return (
    <section class="td-card td-mile">
      <h3>Próximo hito</h3>
      {next ? (
        <div class="td-mile-row">
          <svg viewBox="0 0 100 100" role="img" aria-label={`${Math.floor(next.pct)} % de ${next.label}`}>
            <circle cx="50" cy="50" r={r} fill="none" stroke="rgba(120,120,128,.3)" stroke-width="9" />
            <circle cx="50" cy="50" r={r} fill="none" style={{ stroke: 'var(--lime, #c6f22e)' }} stroke-width="9" stroke-linecap="round" stroke-dasharray={`${(next.pct / 100) * c} ${c}`} transform="rotate(-90 50 50)" />
            <text x="50" y="56" text-anchor="middle">{Math.floor(next.pct)}%</text>
          </svg>
          <p><b>{next.label}</b><span class="td-muted">{done} de {list.length} hitos conseguidos</span></p>
        </div>
      ) : <p class="td-muted">Has conseguido todos los hitos. {done} de {list.length}.</p>}
    </section>
  )
}
