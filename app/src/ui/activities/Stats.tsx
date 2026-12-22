import { stageCircuitIds } from '../../domain/stages'
import { categoryKey, distinctCategories } from '../../domain/taxonomy'
import { useEffect, useMemo, useState } from 'preact/hooks'
import { listActivities, listCircuits, listVehicles } from '../../db/repo'
import {
  byVehicle, filterActivities, series, splitByVehicleType, totals, type Bucket, type Filters,
} from '../../domain/stats'
import {
  ACTIVITY_KINDS, KIND_LABEL, TYPE_LABEL,
  type VehicleType,
} from '../../domain/types'
import { fmtHours, fmtKm } from '../../lib/format'
import { LineBars, METRIC_LABEL, type Metric } from './charts'
import { TotalsBlock } from '../shared/TotalsBlock'
import { useLive } from '../session/useLive'
import { byMode } from '../../domain/mode'
import { getMode } from '../shared/mode'
import { Races } from './Races'
import './stats.css'

const BUCKETS: Array<[Bucket, string]> = [['day', 'Día'], ['week', 'Semana'], ['month', 'Mes'], ['year', 'Año']]
const METRICS = Object.entries(METRIC_LABEL) as Array<[Metric, string]>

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
  if (tabs && tab === 'carreras') {
    return (
      <section class="stats">
        <h1>Estadísticas</h1>
        {tabs}
        <Races />
      </section>
    )
  }

  if (!vehicles || !activities || !circuits) return null
  if (mine.activities.length === 0) {
    return (
      <section class="stats">
        <h1>Estadísticas</h1>
        {tabs}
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
  const split = splitByVehicleType(filtered, vehicles, stageIds)
  const vehicleCount = (type: VehicleType) =>
    vehicles.filter(
      (v) =>
        v.type === type &&
        (!filters.vehicleId || v.id === filters.vehicleId) &&
        (!filters.category || categoryKey(v.category) === categoryKey(filters.category)),
    ).length
  const rows = byVehicle(filtered, vehicles, stageIds)
  const name = (id: string) => {
    const v = vehicles.find((x) => x.id === id)
    return v ? `${v.make} ${v.model}` : 'Desconocido'
  }

  return (
    <section class="stats">
      <h1>Estadísticas</h1>
      {tabs}

      <div class="filters">
        <label>Desde <input type="date" value={filters.from ?? ''} onInput={setFilter('from')} /></label>
        <label>Hasta <input type="date" value={filters.to ?? ''} onInput={setFilter('to')} /></label>
        <label>Vehículo
          <select value={filters.vehicleId ?? ''} onChange={setFilter('vehicleId')}>
            <option value="">Todos</option>
            {mine.vehicles.map((v) => <option value={v.id}>{v.make} {v.model}</option>)}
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
        <button onClick={() => setFilters({})}>Quitar filtros</button>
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
          <TotalsBlock type={scope} t={split[scope]} vehicles={vehicleCount(scope)} />

          <h2 class="section-title">Por vehículo</h2>
          <div class="table-wrap timing">
            <table>
              <thead>
                <tr><th>Vehículo</th><th>Km</th><th>Horas</th><th>Act.</th><th>Vueltas</th><th>Etapas</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.vehicleId}>
                    <td>{name(r.vehicleId)}</td>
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

          <h2 class="section-title">Evolución</h2>
          <div class="filters">
            <label>Periodo
              <select value={bucket} onChange={(e) => setBucket((e.currentTarget as HTMLSelectElement).value as Bucket)}>
                {BUCKETS.map(([k, l]) => <option value={k}>{l}</option>)}
              </select>
            </label>
            <label>Métrica
              <select value={metric} onChange={(e) => setMetric((e.currentTarget as HTMLSelectElement).value as Metric)}>
                {METRICS.map(([k, l]) => <option value={k}>{l}</option>)}
              </select>
            </label>
          </div>
          {chartData.length === 0 ? (
            <p class="empty-state">No hay actividades de vehículos {TYPE_LABEL[scope].toLowerCase()}es con estos filtros.</p>
          ) : (
            <LineBars data={chartData} metric={metric} />
          )}
        </>
      )}
    </section>
  )
}
