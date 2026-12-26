// Dashboard de camiones: cómo te va en el juego elegido.
import type { ComponentChildren } from 'preact'
import { useMemo } from 'preact/hooks'
import { countryOf } from '../../truck/countries'
import { gameTruck3d } from '../../truck/gameArt'
import { addMonths, type Delivery, type TruckGame } from '../../truck/logbook'
import { addDays, top, totals } from '../../truck/stats'
import { dist, money, num, type Units } from '../../truck/units'
import { TruckArtSetup } from './TruckArtSetup'
import { Milestone, Performance, Week } from './TruckInsights'
import { DeliveryList, progress, route, type View } from './truckShared'
import { useTruckImage } from './useTruckImage'

/** Cambio de los últimos 7 días frente a los 7 anteriores, en %; undefined si antes no hubo nada. */
export function weekChange(list: Delivery[], today: string, value: (rows: Delivery[]) => number): number | undefined {
  const between = (from: number, to: number) => value(list.filter((d) => d.date > addDays(today, from) && d.date <= addDays(today, to)))
  const before = between(-14, -7)
  return before ? Math.round(((between(-7, 0) - before) / before) * 100) : undefined
}

const income = (rows: Delivery[], game: TruckGame) => {
  const t = totals(rows)
  return game === 'ETS2' ? t.euros : t.dollars
}

function Figure({ label, value, change }: { label: string; value: string; change?: number }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
      {change !== undefined && <dd class={change === -100 ? 'tk-change' : change < 0 ? 'tk-change down' : change ? 'tk-change up' : 'tk-change'}>{change === -100 ? 'Nada esta semana' : change ? `Esta semana, ${Math.abs(change)} % ${change > 0 ? 'más' : 'menos'} que la pasada` : 'Esta semana, igual que la pasada'}</dd>}
    </div>
  )
}

function Outcome({ jobs }: { jobs: Delivery[] }) {
  const delivered = jobs.filter((d) => d.status === 'entregado')
  const damaged = delivered.filter((d) => d.cargoDamage > 0.01).length
  const parts = [['ok', 'Sin daños', delivered.length - damaged], ['warn', 'Con daños', damaged], ['bad', 'Canceladas', jobs.length - delivered.length]] as const
  return (
    <section class="td-card tk-outcome">
      <h3>Cómo van tus entregas</h3>
      <div class="tk-split" aria-hidden="true">{parts.map(([kind, , n]) => n > 0 && <i key={kind} class={kind} style={{ flexGrow: n }} />)}</div>
      <ul>{parts.map(([kind, label, n]) => <li key={kind}><b>{n}</b><span><i class={kind} />{label}</span></li>)}</ul>
    </section>
  )
}

/** Tu camión en grande, con su matrícula y lo que lleváis hecho juntos. */
function MyTruck({ view, follow, children }: { view: View; follow: () => void; children: ComponentChildren }) {
  const { job, truck, last } = view
  const { render, photo, missing } = useTruckImage(truck)
  const plate = view.sample?.plate || last?.plate
  return (
    <section class="tk-hero" aria-label="Tu camión">
      <div class="tk-truck">
        <div class="tk-truck-id">
          <h2>{truck || 'Sin camión todavía'}</h2>
          {plate && <p class="tk-plate" aria-label={`Matrícula ${plate}`}>{plate}</p>}
          {job ? (
            <div class="tk-trip">
              <p><b>{progress(job)} %</b> del viaje a {job.info.to}</p>
              <progress max={100} value={progress(job)} aria-label="Viaje hecho" />
            </div>
          ) : <p class="muted">{last ? <>Última entrega: {route(last)}</> : 'Coge un encargo en ETS2 y aparecerá aquí.'}</p>}
          <button type="button" onClick={follow}>Ver seguimiento</button>
          {missing && <TruckArtSetup />}
        </div>
        {render
          ? <iframe class="td-3d" key={render} src={gameTruck3d(render)} title={truck} tabIndex={-1} />
          : photo && <img src={photo.thumbUrl} alt={truck} title={photo.credit} />}
      </div>
      {children}
    </section>
  )
}

/** Ingresos de cada uno de los últimos 6 meses, en una curva. */
function Income({ jobs, game, today }: { jobs: Delivery[]; game: TruckGame; today: string }) {
  const months = Array.from({ length: 6 }, (_, i) => {
    const key = addMonths(today.slice(0, 7), i - 5)
    return {
      label: new Date(`${key}-15T12:00`).toLocaleDateString('es', { month: 'short' }),
      value: income(jobs.filter((d) => d.date.startsWith(key)), game),
    }
  })
  const max = Math.max(...months.map((m) => m.value), 1)
  const points = months.map((m, i) => [i * 60, 100 - (m.value / max) * 88] as const)
  const line = points.map(([x, y], i) => (i ? `C${x - 30} ${points[i - 1][1]} ${x - 30} ${y} ${x} ${y}` : `M${x} ${y}`)).join('')
  return (
    <section class="td-card td-profit">
      <h3>Ingresos en el tiempo</h3>
      <p class="td-big">{money(months.reduce((a, m) => a + m.value, 0), game)}<small>últimos 6 meses</small></p>
      <svg viewBox="0 0 300 104" preserveAspectRatio="none" role="img" aria-label={months.map((m) => `${m.label}: ${money(m.value, game)}`).join(', ')}>
        <path class="area" d={`${line}L300 104L0 104Z`} />
        <path class="line" d={line} vector-effect="non-scaling-stroke" />
      </svg>
      <div class="td-axis" aria-hidden="true">{months.map((m) => <span key={m.label}>{m.label}</span>)}</div>
    </section>
  )
}

const COUNTRY = new Intl.DisplayNames(['es'], { type: 'region' })

function Countries({ jobs, game, units }: { jobs: Delivery[]; game: TruckGame; units: Units }) {
  const list = top(jobs, (d) => countryOf(d.to, game), Infinity).sort((a, b) => b.km - a.km).slice(0, 5)
  return (
    <section class="td-card td-countries">
      <h3>Distancia por país</h3>
      {list.length ? (
        <ul>
          {list.map((c) => (
            <li key={c.name}><span>{COUNTRY.of(c.name)}</span><i style={{ '--w': `${(c.km / (list[0].km || 1)) * 100}%` }} /><b>{dist(c.km, units)}</b></li>
          ))}
        </ul>
      ) : <p class="td-muted">Saldrán con tus primeras entregas.</p>}
    </section>
  )
}

export function Dashboard({ rows, view, today, open, follow, all }: { rows: Delivery[]; view: View; today: string; open: (id: string) => void; follow: () => void; all: () => void }) {
  const { game, units } = view
  // mientras conduces llegan varias muestras por segundo: lo que sale de las entregas solo se recalcula si cambian
  const figures = useMemo(() => {
    const t = totals(rows)
    return (
      <dl class="tk-figures">
        <Figure label="Entregas" value={num(t.count)} change={weekChange(rows, today, (r) => totals(r).count)} />
        <Figure label="Distancia" value={dist(t.km, units)} change={weekChange(rows, today, (r) => totals(r).km)} />
        <Figure label="Ingresos" value={money(income(rows, game), game)} change={weekChange(rows, today, (r) => income(r, game))} />
      </dl>
    )
  }, [rows, game, units, today])
  const cards = useMemo(() => {
    const jobs = rows.filter((d) => !d.free)
    return (
      <>
        <div class="tk-cards">
          <Income jobs={jobs} game={game} today={today} />
          <Week rows={rows} today={today} units={units} />
          <Performance rows={rows} game={game} units={units} />
          <Outcome jobs={jobs} />
          <Countries jobs={jobs} game={game} units={units} />
          <Milestone rows={rows} />
        </div>
        {jobs.length > 0 && <DeliveryList title="Últimas entregas" note={<button type="button" onClick={all}>Ver todos los envíos</button>} rows={jobs.slice(0, 6)} units={units} open={view.demo ? undefined : open} />}
      </>
    )
  }, [rows, game, units, today, view.demo])
  return (
    <div class="tk-dash">
      <MyTruck view={view} follow={follow}>{figures}</MyTruck>
      {cards}
    </div>
  )
}
