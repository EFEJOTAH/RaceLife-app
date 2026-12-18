import { useMemo, useState } from 'preact/hooks'
import {
  categoryShare, circuitCoverage, circuitsWithTimes, kindShare, lapCount, percent, pilotLevel, simulatorShare, type Share,
} from '../../domain/dashboard'
import { monthlySeries, mostUsedVehicle, totals } from '../../domain/stats'
import type { Activity, Circuit, Vehicle, VehicleType } from '../../domain/types'
import { fmtHours, fmtKm } from '../../lib/format'
import { LineBars, METRIC_LABEL, type Metric } from '../activities/charts'
import { Ring } from '../shared/Ring'

const METRICS: Metric[] = ['km', 'hours', 'count']

const ICONS: Record<string, string> = {
  garage: 'M3 10l9-6 9 6v10H3z M8 20v-6h8v6',
  flag: 'M5 21V4 M5 4h12l-2 4 2 4H5',
  level: 'M4 20h4v-6H4z M10 20h4V9h-4z M16 20h4V4h-4z',
  month: 'M4 6h16v14H4z M4 10h16 M8 3v4 M16 3v4',
  trophy: 'M7 4h10v5a5 5 0 01-10 0z M7 6H4v2a3 3 0 003 3 M17 6h3v2a3 3 0 01-3 3 M12 14v4 M8 20h8',
  timer: 'M12 21a8 8 0 100-16 8 8 0 000 16 M12 9v4l3 2 M9 2h6',
  car: 'M3 14l2-5h14l2 5v4H3z M7 18v2 M17 18v2',
  chart: 'M4 20V10 M10 20V4 M16 20v-7 M22 20H2',
}

function Title({ icon, children }: { icon: keyof typeof ICONS; children: string }) {
  return (
    <h3>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d={ICONS[icon]} />
      </svg>
      {children}
    </h3>
  )
}

/** Fila con etiqueta, barra y valor, como los controles deslizantes del panel de Gran Turismo. */
function Slider({ label, value, of, text }: { label: string; value: number; of: number; text: string }) {
  const pct = percent(value, of)
  return (
    <div class="slider">
      <span class="slider-label">{label}</span>
      <span class="slider-val">{text}</span>
      <span class="slider-track" aria-hidden="true"><i style={{ width: `${pct}%` }} /><b style={{ left: `${pct}%` }} /></span>
    </div>
  )
}

function Medals({ rows }: { rows: Array<[string, string]> }) {
  return (
    <dl class="medals">
      {rows.map(([k, v], i) => (
        <div key={k} class={`m${i}`}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  )
}

const rowsOf = (shares: Share[]): Array<[string, string]> => shares.slice(0, 3).map((s) => [s.label, `${s.count}`])

/** Panel de mosaicos de Inicio, con la rejilla del de Gran Turismo. Solo cuenta el tipo elegido: real y virtual nunca se mezclan. */
export function Dashboard({
  type, vehicles, activities, circuits,
}: { type: VehicleType; vehicles: Vehicle[]; activities: Activity[]; circuits: Circuit[] }) {
  const [metric, setMetric] = useState<Metric>('km')
  const mine = useMemo(() => vehicles.filter((v) => v.type === type), [vehicles, type])
  const acts = useMemo(() => {
    const ids = new Set(mine.map((v) => v.id))
    return activities.filter((a) => ids.has(a.vehicleId))
  }, [mine, activities])

  const now = new Date()
  const months = useMemo(() => monthlySeries(acts, 6, now), [acts, now.getFullYear(), now.getMonth()])
  const month = months[months.length - 1]
  const best = (k: 'km' | 'count' | 'hours') => Math.max(0, ...months.map((m) => m[k]))
  const all = totals(acts)
  const level = pilotLevel(all.km)
  const top = mostUsedVehicle(acts, mine)
  const cov = circuitCoverage(circuits, acts)
  const timed = circuitsWithTimes(circuits, acts)
  const withMap = circuits.filter((c) => c.trace).length
  const cats = categoryShare(mine, 3)
  const kinds = kindShare(acts)
  const spread = type === 'virtual' ? simulatorShare(mine, 3) : kinds
  const circuitActs = acts.filter((a) => a.kind === 'circuit').length

  return (
    <section class="gt-grid" aria-label="Panel de estadísticas">
      <article class="tile s3">
        <Title icon="garage">Garaje</Title>
        <div class="garage">
          <div>
            <p class="lbl">Nº de vehículos</p>
            <p class="tile-big">{mine.length}<small> {mine.length === 1 ? 'Vehículo' : 'Vehículos'}</small></p>
            <p class="lbl">Actividades</p>
            <p class="tile-mid">{all.count}</p>
          </div>
          <div class="ranking">
            <p class="lbl center">Categoría</p>
            {cats.length === 0 && <p class="muted">Aún no hay vehículos.</p>}
            {cats.map((c, i) => (
              <div class="rank-row" key={c.label}>
                <span class="rank-pos">{i + 1}º</span>
                <span class="rank-name">{c.label}</span>
                <span class="rank-pct">{c.pct} %<small>{c.count} {c.count === 1 ? 'vehículo' : 'vehículos'}</small></span>
              </div>
            ))}
          </div>
        </div>
      </article>

      <article class="tile s3">
        <Title icon="flag">Circuitos</Title>
        <div class="triple">
          <Ring pct={cov.pct} label={`${cov.pct}`} sub="%" tone="rally" />
          <Ring pct={percent(withMap, circuits.length)} label={`${percent(withMap, circuits.length)}`} sub="%" tone="f1" />
          <div class="laurel"><strong>{lapCount(acts)}</strong><span>vueltas</span></div>
          <p class="lbl center">Recorridos<br /><b>{cov.driven} / {cov.total}</b></p>
          <p class="lbl center">Con mapa<br /><b>{withMap} / {circuits.length}</b></p>
          <p class="lbl center">Con tiempo</p>
        </div>
      </article>

      <article class="tile s2">
        <Title icon="level">Nivel de piloto</Title>
        <div class="level">
          <p class="level-n">Nv. {level.level}</p>
          <div class="bar-line" role="img" aria-label={`${level.pct} % del siguiente nivel`}><i style={{ width: `${level.pct}%` }} /></div>
          <p class="lbl center">{level.into} / {level.size} km</p>
          <div class="bar-line" role="img" aria-label="Mes actual frente al mejor mes"><i style={{ width: `${percent(month.km, best('km'))}%` }} /></div>
          <p class="lbl center">Este mes {fmtKm(month.km)} · mejor {fmtKm(best('km'))}</p>
        </div>
      </article>

      <article class="tile s2">
        <Title icon="month">Este mes</Title>
        <p class="tile-head-pct">Progreso <strong>{percent(month.km, best('km'))}</strong> %</p>
        <Slider label="Distancia" value={month.km} of={best('km')} text={`${Math.round(month.km)} / ${Math.round(best('km'))}`} />
        <Slider label="Actividades" value={month.count} of={best('count')} text={`${month.count} / ${best('count')}`} />
        <Slider label="Horas" value={month.hours} of={best('hours')} text={`${fmtHours(month.hours)} / ${fmtHours(best('hours'))}`} />
      </article>

      <article class="tile s2">
        <Title icon="trophy">Experiencia en circuitos</Title>
        <div class="ring-rows">
          <Ring pct={percent(circuitActs, acts.length)} label={`${percent(circuitActs, acts.length)} %`} sub="en circuito" tone="f1" />
          <Medals rows={rowsOf(kinds)} />
        </div>
      </article>

      <article class="tile s2">
        <Title icon="timer">Récords</Title>
        <div class="ring-rows">
          <Ring pct={timed.pct} label={`${timed.pct} %`} sub="con tiempos" tone="rally" />
          <Medals rows={[['Circuitos con tiempo', `${timed.withTimes} / ${timed.driven}`], ['Vueltas', String(lapCount(acts))], ['Con mapa', `${withMap} / ${circuits.length}`]]} />
        </div>
      </article>

      <article class="tile s2">
        <Title icon="car">Más usado</Title>
        {top ? (
          <>
            <p class="tile-name">{top.vehicle.make} {top.vehicle.model}</p>
            <div class="ring-rows">
              <Ring pct={percent(top.count, acts.length)} label={`${percent(top.count, acts.length)} %`} sub="de todas" tone="ok" />
              <Medals rows={[['Actividades', String(top.count)], ['Distancia', fmtKm(top.km)]]} />
            </div>
          </>
        ) : (
          <p class="muted">Aún no hay actividades.</p>
        )}
      </article>

      <article class="tile s2">
        <Title icon="garage">{type === 'virtual' ? 'Simuladores' : 'Tipos de actividad'}</Title>
        <div class="ring-rows">
          <Ring pct={spread[0]?.pct ?? 0} label={`${spread[0]?.pct ?? 0} %`} sub={spread[0]?.label ?? '—'} tone="rally" />
          <Medals rows={rowsOf(spread)} />
        </div>
      </article>

      <article class="tile s6">
        <Title icon="chart">Actividad · últimos 6 meses</Title>
        {acts.length === 0 ? (
          <p class="muted">Aún no hay actividades de vehículos {type === 'real' ? 'reales' : 'virtuales'}.</p>
        ) : (
          <>
            <div class="actions" role="group" aria-label="Qué mostrar">
              {METRICS.map((m) => (
                <button key={m} class={m === metric ? 'primary' : ''} aria-pressed={m === metric} onClick={() => setMetric(m)}>{METRIC_LABEL[m]}</button>
              ))}
            </div>
            <LineBars data={months} metric={metric} />
          </>
        )}
      </article>
    </section>
  )
}
