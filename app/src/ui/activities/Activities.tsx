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

  const name = (id: string) => {
    const v = vehicles.find((x) => x.id === id)
    return v ? `${v.make} ${v.model}` : 'Vehículo desconocido'
  }
  const sorted = [...activities].sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt)

  async function remove(a: Activity) {
    if (confirm(`¿Borrar la actividad del ${fmtDate(a.date)} con ${name(a.vehicleId)}?`)) await deleteActivity(a.id)
  }

  return (
    <section>
      <header class="bar">
        <h1>Actividades</h1>
        {mode === 'real' && window.isSecureContext && <button onClick={() => setEditing('gps')}>Grabar trayecto GPS</button>}
        <button class="primary" onClick={() => setEditing('new')}>Registrar actividad</button>
      </header>
      {sorted.length === 0 ? (
        <p class="empty-state">Aún no hay actividades registradas.</p>
      ) : (
        <ul class="arows">
          {sorted.map((a, i) => {
            const [y, m, d] = a.date.split('-')
            const timing = activityTiming(a, activities)
            const circuit = circuits.find((c) => c.id === a.circuitId)?.name
            const avg = a.distanceKm && a.durationMin ? Math.round(a.distanceKm / (a.durationMin / 60)) : undefined
            return (
              <li class="arow" key={a.id} style={{ '--i': i } as Record<string, number>}>
                <time class="arow-date" dateTime={a.date}><b>{d}</b><span>{MONTHS[Number(m) - 1]}</span><small>{y}</small></time>
                <div class="arow-main">
                  <h2>{name(a.vehicleId)}</h2>
                  <p class="arow-sub"><span class="tag">{KIND_LABEL[a.kind]}</span>{circuit && <span>{circuit}</span>}</p>
                  {a.notes && <p class="muted">{a.notes}</p>}
                </div>
                <dl class="arow-stats">
                  {timing && <div><dt>Mejor vuelta</dt><dd class={`t-${timing.cls}`}>{fmtLapTime(timing.ms)}</dd></div>}
                  <div><dt>Distancia</dt><dd>{a.distanceKm === undefined ? '—' : fmtKm(a.distanceKm)}</dd></div>
                  <div><dt>Tiempo</dt><dd>{fmtDuration(a.durationMin)}</dd></div>
                  <div><dt>Vueltas</dt><dd>{a.laps ?? '—'}</dd></div>
                  {avg !== undefined && <div><dt>Media</dt><dd>{avg}<small> km/h</small></dd></div>}
                </dl>
                <div class="arow-actions">
                  <button onClick={() => setEditing(a)}>Editar</button>
                  <button class="danger" onClick={() => remove(a)}>Borrar</button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
