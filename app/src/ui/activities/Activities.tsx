import { useState } from 'preact/hooks'
import { deleteActivity, listActivities, listCircuits, listVehicles } from '../../db/repo'
import { fmtLapTime } from '../../domain/lapTime'
import { activityTiming } from '../../domain/timing'
import { KIND_LABEL, type Activity } from '../../domain/types'
import { fmtDate, fmtDuration, fmtKm } from '../../lib/format'
import { ActivityForm } from './ActivityForm'
import { GpsTrip } from '../session/GpsTrip'
import { useLive } from '../session/useLive'
import { byMode } from '../../domain/mode'
import { getMode } from '../shared/mode'
import { BrandLogo, logoFile } from '../garage/BrandLogo'
import { classOf } from '../../domain/results'
import { categoryLabel } from '../../domain/taxonomy'
import './activities.css'

export const MONTHS = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC']

export function Activities() {
  const allActivities = useLive(listActivities)
  const allVehicles = useLive(listVehicles)
  const circuits = useLive(listCircuits)
  const [editing, setEditing] = useState<Activity | 'new' | 'gps' | null>(null)

  if (!allActivities || !allVehicles || !circuits) return null
  const mode = getMode()
  const { vehicles, activities } = byMode(mode, allVehicles, allActivities, circuits)
  if (editing === 'gps') return <GpsTrip onSaved={() => setEditing(null)} onCancel={() => setEditing(null)} />
  if (editing) {
    const done = () => setEditing(null)
    return <ActivityForm activity={editing === 'new' ? undefined : editing} onSaved={done} onCancel={done} />
  }

  const car = (id: string) => vehicles.find((x) => x.id === id)
  const name = (id: string) => {
    const v = car(id)
    return v ? `${v.make} ${v.model}` : 'Vehículo desconocido'
  }
  const sorted = [...activities].sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt)

  // por mes, con su suma: se ve de un golpe cuánto se ha conducido
  const months = new Map<string, Activity[]>()
  for (const a of sorted) months.set(a.date.slice(0, 7), [...(months.get(a.date.slice(0, 7)) ?? []), a])
  const sum = (list: Activity[], key: 'distanceKm' | 'durationMin') => list.reduce((t, a) => t + (a[key] ?? 0), 0)

  function row(a: Activity) {
    const v = car(a.vehicleId)
    const category = categoryLabel(v?.category)
    const cls = classOf(category)
    const day = new Date(`${a.date}T12:00`)
    const timing = activityTiming(a, activities)
    const circuit = circuits!.find((c) => c.id === a.circuitId)?.name
    const avg = a.distanceKm && a.durationMin ? Math.round(a.distanceKm / (a.durationMin / 60)) : undefined
    return (
      <li class="act" key={a.id}>
        <time class="act-day" dateTime={a.date}><b>{day.getDate()}</b><span>{day.toLocaleDateString('es-ES', { weekday: 'short' })}</span></time>
        <span class="act-logo" aria-hidden="true">{v && logoFile(v.make) ? <BrandLogo make={v.make} /> : <i>{(v?.make ?? '?').slice(0, 3)}</i>}</span>
        <div class="act-id">
          <h3>{name(a.vehicleId)}</h3>
          <p>
            {category && <span class="act-cls" data-cls={cls.key}>{cls.label}</span>}
            <span>{KIND_LABEL[a.kind]}</span>
            {circuit && <span>{circuit}</span>}
          </p>
          {a.notes && <p class="act-note">{a.notes}</p>}
        </div>
        <dl class="act-data">
          <div><dt>Mejor vuelta</dt><dd data-time={timing?.cls}>{timing ? fmtLapTime(timing.ms) : '—'}</dd></div>
          <div><dt>Distancia</dt><dd>{a.distanceKm === undefined ? '—' : fmtKm(a.distanceKm)}</dd></div>
          <div><dt>Tiempo</dt><dd>{fmtDuration(a.durationMin)}</dd></div>
          <div><dt>Vueltas</dt><dd>{a.laps ?? '—'}</dd></div>
          <div><dt>Media</dt><dd>{avg === undefined ? '—' : `${avg} km/h`}</dd></div>
        </dl>
        <div class="act-do">
          <button onClick={() => setEditing(a)}>Editar</button>
          <button class="danger" onClick={() => remove(a)}>Borrar</button>
        </div>
      </li>
    )
  }

  async function remove(a: Activity) {
    if (confirm(`¿Borrar la actividad del ${fmtDate(a.date)} con ${name(a.vehicleId)}?`)) await deleteActivity(a.id)
  }

  return (
    <section class="acts">
      <header class="bar">
        <h1>Actividades</h1>
        {mode === 'real' && window.isSecureContext && <button onClick={() => setEditing('gps')}>Grabar trayecto GPS</button>}
        <button class="primary" onClick={() => setEditing('new')}>Registrar actividad</button>
      </header>
      {sorted.length === 0 ? (
        <p class="empty-state">Aún no hay actividades registradas.<button class="primary cta" onClick={() => setEditing('new')}>Registrar la primera</button></p>
      ) : (
        [...months].map(([month, list]) => {
          const title = new Date(`${month}-01T12:00`).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }).replace(' de ', ' ')
          return (
            <section class="act-month" key={month}>
              <header>
                <h2>{title[0].toUpperCase() + title.slice(1)}</h2>
                <span>{list.length === 1 ? '1 actividad' : `${list.length} actividades`}</span>
                <span>{fmtKm(sum(list, 'distanceKm'))}</span>
                <span>{fmtDuration(sum(list, 'durationMin'))}</span>
              </header>
              <ol>{list.map(row)}</ol>
            </section>
          )
        })
      )}
    </section>
  )
}
