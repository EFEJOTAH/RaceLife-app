// Tres tarjetas del dashboard: rendimiento (lo que ganas y gastas por km y hora), la semana con tu racha y el próximo hito.
import { driven, type Delivery, type TruckGame } from '../../truck/logbook'
import { addDays, awards, counts, totals } from '../../truck/stats'
import { consumption, dist, money, speed, toUnit, type Units } from '../../truck/units'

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

export function Performance({ rows, game, units }: { rows: Delivery[]; game: TruckGame; units: Units }) {
  const t = totals(rows)
  const income = game === 'ETS2' ? t.euros : t.dollars
  const clean = cleanRate(rows)
  const items: [string, string][] = [
    [`Ganas por ${units.distance === 'mi' ? 'milla' : 'km'}`, t.km ? money(income / toUnit(t.km, units), game, 2) : '—'],
    ['Ganas por hora', t.hours ? money(income / t.hours, game) : '—'],
    ['Consumo', consumption(t.l100, units)],
    ['Velocidad media', t.avgKmh ? speed(t.avgKmh, units) : '—'],
    ['Media por entrega', t.avgKm ? dist(t.avgKm, units) : '—'],
    ['Entregas limpias', clean === undefined ? '—' : `${clean} %`],
  ]
  return (
    <section class="td-card td-perf">
      <h3>Rendimiento</h3>
      <dl>{items.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {t.fineCount > 0 && <p class="td-muted">{t.fineCount} {t.fineCount === 1 ? 'multa' : 'multas'} en total: {money(t.fines, game)}.</p>}
    </section>
  )
}

export function Week({ rows, today, units }: { rows: Delivery[]; today: string; units: Units }) {
  const days = lastWeek(rows, today)
  const max = Math.max(...days.map((d) => d.km), 1)
  const streak = streakDays(rows, today)
  const total = days.reduce((s, d) => s + d.km, 0)
  return (
    <section class="td-card td-week">
      <h3>Tu semana</h3>
      <p class="td-big">{dist(total, units)}<small>{streak > 0 ? `racha de ${streak} ${streak === 1 ? 'día' : 'días'}` : 'sin racha todavía'}</small></p>
      <div class="td-bars" role="img" aria-label={days.map((d) => `${d.day}: ${dist(d.km, units)}`).join(', ')}>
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
  return (
    <section class="td-card tk-mile">
      <h3>Próximo hito</h3>
      {next && <p class="td-big">{next.label}<small>{Math.floor(next.pct)} % hecho</small></p>}
      {next && <progress max={100} value={next.pct} aria-label={next.label} />}
      <p class="td-muted">{next ? `${done} de ${list.length} hitos conseguidos` : `Has conseguido los ${list.length} hitos.`}</p>
    </section>
  )
}
