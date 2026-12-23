import { stageCircuitIds } from '../../domain/stages'
import { distinctCategories } from '../../domain/taxonomy'
import { useEffect, useMemo, useState } from 'preact/hooks'
import { BrandLogo } from '../garage/BrandLogo'
import { listActivities, listCircuits, listVehicles } from '../../db/repo'
import {
  byVehicle, filterActivities, series, totals, type Bucket, type Filters,
} from '../../domain/stats'
import { ACTIVITY_KINDS, KIND_LABEL } from '../../domain/types'
import { vehicleName, vehicleNamer } from '../../domain/vehicleName'
import { fmtHours, fmtKm } from '../../lib/format'
import { MetricBars, METRIC_LABEL, type Metric } from './charts'
import { useLive } from '../session/useLive'
import { byMode } from '../../domain/mode'
import { getMode } from '../shared/mode'
import { Races } from './Races'

const BUCKETS: Array<[Bucket, string]> = [['day', 'Día'], ['week', 'Semana'], ['month', 'Mes'], ['year', 'Año']]

export function Stats() {
  const vehicles = useLive(listVehicles)
  const activities = useLive(listActivities)
  const circuits = useLive(listCircuits)
  const [filters, setFilters] = useState<Filters>({})
  const [bucket, setBucket] = useState<Bucket>('month')
  const [metric, setMetric] = useState<Metric>('km')
  const scope = getMode()
  const [tab, setTab] = useState<'actividad' | 'carreras'>('actividad')
  useEffect(() => setFilters({}), [scope])

  // solo lo del modo elegido en el menú
  const mine = useMemo(() => byMode(scope, vehicles ?? [], activities ?? [], circuits ?? []), [scope, vehicles, activities, circuits])
  const filtered = useMemo(() => filterActivities(mine.activities, mine.vehicles, filters), [mine, filters])
  const chartData = useMemo(() => series(filtered, bucket), [filtered, bucket])

  // las carreras son del simulador: solo en modo virtual
  const tabs = scope === 'virtual' && (
    <nav class="lb-tabs" role="tablist" aria-label="Estadísticas">
      {(['actividad', 'carreras'] as const).map((k) => (
        <button key={k} role="tab" aria-selected={k === tab} class={k === tab ? 'on' : ''} onClick={() => setTab(k)}>{k === 'actividad' ? 'Actividad' : 'Carreras'}</button>
      ))}
    </nav>
  )
  const head = <header class="bar"><h1>Estadísticas</h1>{tabs}</header>
  if (tabs && tab === 'carreras') {
    return (
      <section class="stats">
        {head}
        <Races />
      </section>
    )
  }

  if (!vehicles || !activities || !circuits) return null
  if (mine.activities.length === 0) {
    return (
      <section class="stats">
        {head}
        <p class="empty-state">Aún no hay actividades que mostrar.<a class="cta" href="#/actividades">Ir a Actividades</a></p>
      </section>
    )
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

  // lo hecho en un tramo cuenta como etapa completada, no como vuelta
  const stageIds = stageCircuitIds(circuits)
  const all = totals(filtered, stageIds)
  const rows = byVehicle(filtered, vehicles, stageIds)
  const name = vehicleNamer(vehicles)
  const most = Math.max(...rows.map((r) => r.km), 1)
  const make = (id: string) => vehicles.find((v) => v.id === id)?.make ?? ''
  const chosen: Array<[Metric, string]> = [['km', fmtKm(all.km)], ['hours', fmtHours(all.hours)], ['count', String(all.count)]]

  return (
    <section class="stats">
      {head}

      <div class="filters">
        <label>Desde <input type="date" value={filters.from ?? ''} onInput={setFilter('from')} /></label>
        <label>Hasta <input type="date" value={filters.to ?? ''} onInput={setFilter('to')} /></label>
        <label>Vehículo
          <select value={filters.vehicleId ?? ''} onChange={setFilter('vehicleId')}>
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
        {Object.keys(filters).length > 0 && <button onClick={() => setFilters({})}>Quitar filtros</button>}
      </div>

      {(all.missingDistance > 0 || all.missingDuration > 0) && (
        <p class="notice" role="status">
          {all.missingDistance} actividades sin distancia y {all.missingDuration} sin duración no cuentan en estos totales.
        </p>
      )}

      {filtered.length === 0 ? (
        <p class="empty-state">Ninguna actividad coincide con los filtros.</p>
      ) : (
        <>
          <section class="panel evo" aria-label="Totales y evolución">
            <div class="evo-top">
              <div class="evo-pick" role="group" aria-label="Qué dibuja la gráfica">
                {chosen.map(([k, value]) => (
                  <button key={k} aria-pressed={k === metric} onClick={() => setMetric(k)}>{METRIC_LABEL[k]}<b>{value}</b></button>
                ))}
              </div>
              <dl>
                {([['Vueltas', all.laps], ['Etapas', all.stages], ['Vehículos', rows.length]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
              </dl>
            </div>
            <MetricBars data={chartData} metric={metric} />
            <div class="type-switch" role="group" aria-label="Periodo">
              {BUCKETS.map(([k, l]) => <button key={k} aria-pressed={k === bucket} onClick={() => setBucket(k)}>{l}</button>)}
            </div>
          </section>

          <h2 class="section-title">Por vehículo</h2>
          <div class="panel by-car">
            <table>
              <thead>
                <tr><th>Vehículo</th><th>Km</th><th>Horas</th><th>Actividades</th><th>Vueltas</th><th>Etapas</th></tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.vehicleId}>
                    <td>
                      <div class="by-id">
                        <b class="by-pos">{i + 1}</b>
                        <span class="by-logo" aria-hidden="true"><BrandLogo make={make(r.vehicleId)} /></span>
                        <span class="by-name">{name(r.vehicleId)}<i style={{ width: `${(r.km / most) * 100}%` }} /></span>
                      </div>
                    </td>
                    <td>{fmtKm(r.km)}</td>
                    <td>{fmtHours(r.hours)}</td>
                    <td>{r.count}</td>
                    <td>{r.laps}</td>
                    <td>{r.stages}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}
