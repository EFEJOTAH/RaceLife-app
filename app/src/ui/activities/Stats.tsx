import { useEffect, useMemo, useState } from 'preact/hooks'
import { listActivities, listCircuits, listResults, listVehicles } from '../../db/repo'
import { byMode } from '../../domain/mode'
import { before, dayCount, daysOf, inPeriod, measure, periodAt, progress, running, type Metric, type Period, type Span } from '../../domain/period'
import { stageCircuitIds } from '../../domain/stages'
import { byVehicle, filterActivities, totals, type Filters } from '../../domain/stats'
import { streakStats } from '../../domain/streaks'
import { distinctCategories } from '../../domain/taxonomy'
import { ACTIVITY_KINDS, KIND_LABEL, type Activity } from '../../domain/types'
import { vehicleName, vehicleNamer } from '../../domain/vehicleName'
import { fmtDate, fmtKm, isoDay } from '../../lib/format'
import { useLive } from '../session/useLive'
import { getMode } from '../shared/mode'
import { useSlug } from '../shared/nav'
import { Album } from './Album'
import { CarUse } from './CarUse'
import { Improve } from './Improve'
import { Pilot } from './Pilot'
import { Races } from './Races'
import { Versus } from './Versus'
import { YearMap } from './YearMap'

const SPANS: [Exclude<Span, 'range'>, string][] = [['week', 'Semana'], ['month', 'Mes'], ['year', 'Año'], ['all', 'Todo']]
/** «2.432», y con un decimal por debajo de cien: «14,1». */
const figure = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: Math.abs(n) < 100 ? 1 : 0, useGrouping: true })
const many = (n: number, one: string, more: string) => `${figure(n)} ${n === 1 ? one : more}`
const SHOW: Record<Metric, (n: number) => string> = { km: (n) => `${figure(n)} km`, hours: (n) => `${figure(n)} h`, count: (n) => many(n, 'actividad', 'actividades'), laps: (n) => many(n, 'vuelta', 'vueltas') }
const say = (iso: string, opts: Intl.DateTimeFormatOptions) => new Date(`${iso}T12:00`).toLocaleDateString('es-ES', opts)

function title(p: Period): string {
  if (p.span === 'year') return p.from.slice(0, 4)
  if (p.span === 'month') { const s = say(p.from, { month: 'long', year: 'numeric' }); return s[0].toUpperCase() + s.slice(1) }
  return `${say(p.from, { day: 'numeric', month: 'short' })} – ${say(p.to, { day: 'numeric', month: 'short', year: 'numeric' })}`
}
/** El periodo de antes, como se dice: «noviembre», «la semana anterior», «2025». */
const past = (p: Period) => (p.span === 'month' ? say(p.from, { month: 'long' }) : p.span === 'year' ? p.from.slice(0, 4) : p.span === 'week' ? 'la semana anterior' : `los ${dayCount(p)} días de antes`)

/** Lo mejor de ese tiempo; lo que no hay, no sale. */
function records(acts: Activity[], every: Activity[], name: (id: string) => string): [string, string, string][] {
  const fast = acts.reduce<Activity | undefined>((m, a) => ((a.maxKmh ?? 0) > (m?.maxKmh ?? 0) ? a : m), undefined)
  const days = new Map<string, number>()
  for (const a of acts) days.set(a.date, (days.get(a.date) ?? 0) + (a.distanceKm ?? 0))
  const long = [...days].sort((a, b) => b[1] - a[1])[0], run = streakStats(every, isoDay())
  return [
    ...(fast?.maxKmh ? [['Velocidad máxima', `${Math.round(fast.maxKmh)} km/h`, name(fast.vehicleId)] as [string, string, string]] : []),
    ...(long?.[1] ? [['Día más largo', fmtKm(Math.round(long[1])), fmtDate(long[0])] as [string, string, string]] : []),
    ...(run.bestStreak > 1 ? [['Mejor racha', `${run.bestStreak} días seguidos`, run.currentStreak > 1 ? `Ahora llevas ${run.currentStreak}` : 'En todo tu historial'] as [string, string, string]] : []),
  ]
}

const TABS = { actividad: 'Actividad', carreras: 'Carreras', album: 'Álbum', piloto: 'Piloto' } as const
type Tab = keyof typeof TABS

export function Stats() {
  const vehicles = useLive(listVehicles), activities = useLive(listActivities), circuits = useLive(listCircuits), results = useLive(listResults)
  const [filters, setFilters] = useState<Filters>({})
  const [span, setSpan] = useState<Exclude<Span, 'range'>>('month')
  const [at, setAt] = useState<string>()
  const [metric, setMetric] = useState<Metric>('km')
  const scope = getMode()
  const slug = useSlug() // el pase de Inicio lleva aquí: #/estadisticas/piloto
  const [tab, setTab] = useState<Tab>('actividad')
  useEffect(() => { if (slug && slug in TABS) setTab(slug as Tab) }, [slug])
  useEffect(() => { setFilters({}); setAt(undefined) }, [scope])

  // solo lo del modo elegido en el menú
  const mine = useMemo(() => byMode(scope, vehicles ?? [], activities ?? [], circuits ?? []), [scope, vehicles, activities, circuits])

  // las carreras son del simulador: solo en modo virtual
  const kinds = (Object.keys(TABS) as Tab[]).filter((k) => (k !== 'carreras' && k !== 'album') || scope === 'virtual')
  const tabs = (
    <nav class="lb-tabs" role="tablist" aria-label="Estadísticas">
      {kinds.map((k) => (
        <button key={k} role="tab" aria-selected={k === tab} class={k === tab ? 'on' : ''} onClick={() => setTab(k)}>{TABS[k]}</button>
      ))}
    </nav>
  )
  const head = <header class="bar"><h1>Estadísticas</h1>{tabs}</header>
  if (tab === 'carreras' && scope === 'virtual') return <section class="stats">{head}<Races /></section>

  if (!vehicles || !activities || !circuits || !results) return null
  if (tab === 'album' && scope === 'virtual') return <section class="stats">{head}<Album results={results} /></section>
  if (tab === 'piloto') return <section class="stats">{head}<Pilot activities={mine.activities} circuits={mine.circuits} results={scope === 'virtual' ? results : []} /></section>
  if (mine.activities.length === 0) {
    return <section class="stats">{head}<p class="empty-state">Sal a rodar y aquí verás cuánto haces, con qué coche y en qué circuitos bajas tus tiempos.<a class="cta" href="#/actividades">Ir a Actividades</a></p></section>
  }

  const setFilter = (key: keyof Filters) => (e: Event) => {
    const value = (e.currentTarget as HTMLInputElement).value
    setFilters((prev) => {
      const next: Record<string, string> = { ...prev }
      if (value === '') delete next[key]
      else next[key] = value
      return next as Filters
    })
  }

  // el periodo: el que se elige arriba o, si se ponen fechas en los filtros, ese
  const today = isoDay(), dates = mine.activities.map((a) => a.date).sort(), first = dates[0], latest = dates.at(-1)! > today ? dates.at(-1)! : today
  const { from, to, ...rest } = filters, { vehicleId, ...others } = rest
  const period: Period = from || to ? { span: 'range', from: from ?? first, to: to && to >= (from ?? first) ? to : latest }
    : span === 'all' ? { span, from: first, to: latest }
      // sin nada este mes, se abre por el último en que se rodó
      : periodAt(at ?? (dates.at(-1)! >= periodAt(today, span).from ? today : dates.at(-1)!), span)
  const prev = before(period)
  const byCar = filterActivities(mine.activities, mine.vehicles, others), base = vehicleId ? byCar.filter((a) => a.vehicleId === vehicleId) : byCar
  const shown = base.filter(inPeriod(period)), old = prev ? base.filter(inPeriod(prev)) : []

  const stageIds = stageCircuitIds(circuits), value = (m: Metric) => (a: Activity) => measure(a, m, stageIds)
  // sin nada antes con lo que compararse, la gráfica empieza el primer día que se rodó
  const drawn = !old.length && first > period.from && first <= period.to ? { ...period, from: first } : period
  const days = daysOf(drawn), going = period.from <= today && period.to > today, upTo = going ? days.indexOf(today) + 1 : days.length
  const line = (m: Metric) => running(shown, drawn, value(m)).slice(0, upTo)
  const ghost = (m: Metric) => (prev && old.length ? running(old, prev, value(m)) : undefined)
  const now = line(metric), then = ghost(metric), diff = then ? now.at(-1)! - (then[Math.min(upTo, then.length) - 1] ?? 0) : 0
  const gap = Number(diff.toFixed(1))
  const story = !prev ? `Todo lo que has rodado desde el ${say(first, { day: 'numeric', month: 'long', year: 'numeric' })}.`
    : !then ? (first >= period.from && first <= period.to ? `Empezaste el ${say(first, { day: 'numeric', month: 'long', year: 'numeric' })}.` : shown.length ? `No hay nada en ${past(prev)} con lo que compararte.` : 'Aquí no rodaste.')
      : !gap ? `${going ? 'Vas' : 'Quedaste'} igual que ${past(prev)}.`
        : going ? `Vas ${SHOW[metric](Math.abs(gap))} por ${gap > 0 ? 'delante' : 'detrás'} de ${past(prev)}.`
          : `${SHOW[metric](Math.abs(gap))} ${gap > 0 ? 'más' : 'menos'} que ${prev.span === 'week' ? '' : 'en '}${past(prev)}.`

  const byId = new Map(vehicles.map((v) => [v.id, v])), tracks = new Map(circuits.map((c) => [c.id, c])), name = vehicleNamer(vehicles)
  const onDay = new Map<string, Activity[]>()
  for (const a of base) onDay.set(a.date, [...(onDay.get(a.date) ?? []), a])
  const dayNote = (d: string) => [...new Set((onDay.get(d) ?? []).map((a) => (a.circuitId && tracks.get(a.circuitId)?.name) || name(a.vehicleId)))].slice(0, 2).join(' y ')
  const heat = new Map([...onDay].map(([d, list]) => [d, list.reduce((s, a) => s + value(metric)(a), 0)]))

  const sum = (acts: Activity[], m: Metric) => acts.reduce((s, a) => s + value(m)(a), 0)
  const cars = byVehicle(byCar.filter(inPeriod(period)), mine.vehicles, stageIds).map((r) => {
    const acts = byCar.filter((a) => a.vehicleId === r.vehicleId && inPeriod(period)(a)), n = sum(acts, metric)
    return { car: byId.get(r.vehicleId)!, value: n, text: SHOW[metric](n), rest: (['km', 'hours', 'laps', 'count'] as const).filter((m) => m !== metric && sum(acts, m) > 0).map((m) => SHOW[m](sum(acts, m))).join(', ') }
  }).sort((a, b) => b.value - a.value)
  const better = progress(base, period).filter((p) => tracks.has(p.circuitId) && byId.has(p.vehicleId)), marks = records(shown, base, name), all = totals(shown, stageIds)
  const extra = Object.keys(filters).filter((k) => k !== 'vehicleId').length
  const go = (p: Period) => setAt(p.from > today ? today : p.from)
  const next = span !== 'all' && period.span !== 'range' && periodAt(new Date(Date.parse(`${period.to}T12:00Z`) + 86_400_000).toISOString().slice(0, 10), span)
  const figures: [Metric, string][] = [['km', 'Kilómetros'], ['hours', 'Horas'], ['count', 'Actividades'], ['laps', all.laps || !all.stages ? 'Vueltas' : 'Etapas']]

  return (
    <section class="stats">
      {head}

      <div class="stats-tools">
        <div class="type-switch" role="group" aria-label="Periodo">
          {SPANS.map(([k, l]) => <button key={k} aria-pressed={period.span === k} onClick={() => { setSpan(k); setFilters(rest) }}>{l}</button>)}
        </div>
        {period.span !== 'all' && (
          <div class="stepper">
            {period.span !== 'range' && <button type="button" aria-label="Periodo anterior" disabled={period.from <= first} onClick={() => prev && go(prev)}>‹</button>}
            <strong aria-live="polite">{title(period)}</strong>
            {period.span !== 'range' && <button type="button" aria-label="Periodo siguiente" disabled={!next || next.from > latest} onClick={() => next && go(next)}>›</button>}
          </div>
        )}
        {vehicleId && <button type="button" class="only" onClick={() => setFilters(({ vehicleId: _, ...f }) => f)} aria-label={`Quitar ${name(vehicleId)} y ver todos los coches`}>{name(vehicleId)} ×</button>}
        <details class="more-filters">
          <summary>Filtros{extra > 0 && <b>{extra}</b>}</summary>
          <div class="filters">
            <label>Desde <input type="date" value={from ?? ''} onInput={setFilter('from')} /></label>
            <label>Hasta <input type="date" value={to ?? ''} onInput={setFilter('to')} /></label>
            <label>Vehículo
              <select value={vehicleId ?? ''} onChange={setFilter('vehicleId')}>
                <option value="">Todos</option>
                {mine.vehicles.map((v) => <option key={v.id} value={v.id}>{vehicleName(v)}</option>)}
              </select>
            </label>
            <label>Categoría
              <select value={filters.category ?? ''} onChange={setFilter('category')}>
                <option value="">Todas</option>
                {distinctCategories(mine.vehicles).map((c) => <option value={c}>{c}</option>)}
              </select>
            </label>
            <label>Tipo de actividad
              <select value={filters.kind ?? ''} onChange={setFilter('kind')}>
                <option value="">Todos</option>
                {ACTIVITY_KINDS.map((k) => <option value={k}>{KIND_LABEL[k]}</option>)}
              </select>
            </label>
            {Object.keys(filters).length > 0 && <button type="button" onClick={() => setFilters({})}>Quitar filtros</button>}
          </div>
        </details>
      </div>

      <section class="panel pace" aria-label="Lo que llevas">
        <div class="figures" role="group" aria-label="Qué se compara">
          {figures.filter(([m]) => m === metric || sum(shown, m) || sum(old, m)).map(([m, label]) => {
            const total = sum(shown, m), g = ghost(m), d = g ? Number((total - (g[Math.min(upTo, g.length) - 1] ?? 0)).toFixed(1)) : 0
            return (
              <button type="button" key={m} aria-pressed={m === metric} onClick={() => setMetric(m)}>
                <span>{label}</span><b key={total}>{figure(total)}</b>{g && <small class={d > 0 ? 'up' : d < 0 ? 'down' : ''}>{d > 0 ? '+' : d < 0 ? '−' : ''}{figure(Math.abs(d))}</small>}
              </button>
            )
          })}
        </div>
        <h2>{story}</h2>
        <Versus days={days} period={drawn} mine={now} ghost={then} ghostName={prev && (prev.span === 'range' || prev.span === 'week' ? 'Antes' : past(prev)[0].toUpperCase() + past(prev).slice(1))} show={SHOW[metric]} tick={figure} note={dayNote}
          alt={`${SHOW[metric](now.at(-1) ?? 0)} en ${title(period)}. ${story}`} />
      </section>

      <div class="stats-pair">
        {cars.length > 0 && (
          <section class="panel" aria-label="Coches"><h2>Con qué ruedas</h2>
            <CarUse cars={cars} picked={vehicleId} onPick={(id) => setFilters(({ vehicleId: _, ...f }) => (id ? { ...f, vehicleId: id } : f))} />
          </section>
        )}
        {base.some((a) => a.lapTimes?.length) && <section class="panel" aria-label="Mejoras"><h2>Dónde mejoras</h2>
          {better.length > 0 ? <Improve list={better} circuits={tracks} name={name} /> : <p class="muted">Repite un circuito con el mismo coche en otro día y aquí verás cuánto bajas.</p>}
        </section>}
      </div>

      <section class="panel" aria-label="Constancia"><h2>Tus días al volante</h2>
        <YearMap until={period.to < periodAt(`${Number(latest.slice(0, 4)) - 1}${latest.slice(4)}`, 'week').to ? period.to : latest} today={latest} period={period} values={heat} show={SHOW[metric]} note={dayNote} onPick={(d) => { setSpan('week'); setFilters(rest); setAt(d) }} />
        {marks.length > 0 && <dl class="marks">{marks.map(([label, v, note]) => <div key={label}><dt>{label}</dt><dd>{v}<small>{note}</small></dd></div>)}</dl>}
      </section>
      {(all.missingDistance > 0 || all.missingDuration > 0) && <p class="muted missing">{[all.missingDistance && `${many(all.missingDistance, 'actividad', 'actividades')} sin distancia`, all.missingDuration && `${many(all.missingDuration, 'actividad', 'actividades')} sin duración`].filter(Boolean).join(' y ')}: no suman en estos totales.</p>}
    </section>
  )
}
