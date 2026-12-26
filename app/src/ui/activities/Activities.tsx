import { useState } from 'preact/hooks'
import { deleteActivity, listActivities, listCircuits, listVehicles } from '../../db/repo'
import { fmtLapTime } from '../../domain/lapTime'
import { activityTiming, type TimingClass } from '../../domain/timing'
import { KIND_LABEL, ownNote, type Activity } from '../../domain/types'
import { vehicleName } from '../../domain/vehicleName'
import { fmtDate, fmtDuration, fmtKm } from '../../lib/format'
import { enter, fold, leave } from '../../lib/morph'
import { ActivityForm } from './ActivityForm'
import { matchesName } from '../../domain/search'
import { SearchBox } from '../shared/SearchBox'
import { GpsTrip } from '../session/GpsTrip'
import { useLive } from '../session/useLive'
import { byMode } from '../../domain/mode'
import { getMode } from '../shared/mode'
import { BrandLogo, logoFile } from '../garage/BrandLogo'
import { classOf } from '../../domain/results'
import { categoryLabel } from '../../domain/taxonomy'

/** Colores de cronometraje, aquí con rotulador fluorescente sobre la hoja. */
const TIMING: Record<TimingClass, string> = { purple: 'La mejor de todas', green: 'La mejor con ese coche', yellow: 'Las demás' }

const icon = { viewBox: '0 0 24 24', width: 20, height: 20, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': true } as const
const Pencil = () => <svg {...icon}><path d="M4 20l1-5L16 4l4 4L9 19zM14 6l4 4" /></svg>
const Bin = () => <svg {...icon}><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" /></svg>

export function Activities() {
  const allActivities = useLive(listActivities)
  const allVehicles = useLive(listVehicles)
  const circuits = useLive(listCircuits)
  const [editing, setEditing] = useState<Activity | 'new' | 'gps' | null>(null)
  const [query, setQuery] = useState('')
  const edit = (what: Activity | 'new' | 'gps') => void enter(() => setEditing(what))
  const done = () => void leave(() => setEditing(null))

  if (!allActivities || !allVehicles || !circuits) return null
  const mode = getMode()
  const { vehicles, activities } = byMode(mode, allVehicles, allActivities, circuits)

  const car = (id: string) => vehicles.find((x) => x.id === id)
  const name = (id: string) => vehicleName(car(id))
  const words = (a: Activity) => [name(a.vehicleId), categoryLabel(car(a.vehicleId)?.category), circuits.find((c) => c.id === a.circuitId)?.name, KIND_LABEL[a.kind], ownNote(a)].join(' ')
  const sorted = activities.filter((a) => matchesName(words(a), query)).sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt)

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
        <time dateTime={a.date}><b>{day.getDate()}</b>{day.toLocaleDateString('es-ES', { weekday: 'short' })}</time>
        <span class="act-logo" aria-hidden="true">{v && logoFile(v.make) ? <BrandLogo make={v.make} /> : (v?.make ?? '?').slice(0, 3)}</span>
        <div class="act-id">
          <h3>{name(a.vehicleId)}</h3>
          <p>
            {category && <span class="act-cls" data-cls={cls.key}>{cls.label}</span>}
            {(circuit === undefined || a.kind !== 'circuit') && <span>{KIND_LABEL[a.kind]}</span>}
            {circuit && <span>{circuit}</span>}
          </p>
        </div>
        <dl>
          <div class="act-best"><dt>Mejor vuelta</dt><dd>{timing ? <mark data-time={timing.cls} title={TIMING[timing.cls]}>{fmtLapTime(timing.ms)}</mark> : '—'}</dd></div>
          <div><dt>Distancia</dt><dd>{a.distanceKm === undefined ? '—' : fmtKm(a.distanceKm)}</dd></div>
          <div><dt>Tiempo</dt><dd>{fmtDuration(a.durationMin)}</dd></div>
          <div><dt>Vueltas</dt><dd>{a.laps ?? '—'}</dd></div>
          <div><dt>Media</dt><dd>{avg === undefined ? '—' : `${avg} km/h`}</dd></div>
        </dl>
        <div class="act-do">
          <button aria-label={`Editar ${name(a.vehicleId)}, ${fmtDate(a.date)}`} title="Editar" onClick={() => edit(a)}><Pencil /></button>
          <button class="act-del" aria-label={`Borrar ${name(a.vehicleId)}, ${fmtDate(a.date)}`} title="Borrar" onClick={(e) => void remove(a, e.currentTarget)}><Bin /></button>
        </div>
        {ownNote(a) && <p class="act-note">{ownNote(a)}</p>}
      </li>
    )
  }

  async function remove(a: Activity, button: Element) {
    if (confirm(`¿Borrar la actividad del ${fmtDate(a.date)} con ${name(a.vehicleId)}?`)) await fold(button.closest('li'), () => deleteActivity(a.id))
  }

  return (
    <>
    {editing === 'gps' ? <GpsTrip onSaved={done} onCancel={done} />
      : editing && <ActivityForm activity={editing === 'new' ? undefined : editing} onSaved={done} onCancel={done} />}
    {/* se esconde, no se quita: al volver, la lista sigue por donde estabas */}
    <section class="acts" hidden={!!editing}>
      <header class="bar">
        <h1>Actividades</h1>
        {mode === 'real' && window.isSecureContext && <button onClick={() => edit('gps')}>Grabar trayecto GPS</button>}
        <button class="primary" onClick={() => edit('new')}>Registrar actividad</button>
      </header>
      {activities.length === 0 ? (
        <p class="empty-state">Aún no hay actividades registradas.<button class="primary cta" onClick={() => edit('new')}>Registrar la primera</button></p>
      ) : (
        <>
        <SearchBox value={query} onInput={setQuery} label="Buscar actividades" placeholder="Buscar por coche, circuito o nota…" />
        {!sorted.length && <p class="empty-state">Ninguna coincide. <button onClick={() => setQuery('')}>Quitar la búsqueda</button></p>}
        <ul class="act-key">{(['purple', 'green', 'yellow'] as const).map((k) => <li key={k}><mark data-time={k}>1:23.4</mark>{TIMING[k]}</li>)}</ul>
        {[...months].map(([month, list]) => {
          const title = new Date(`${month}-01T12:00`).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }).replace(' de ', ' ')
          return (
            <section class="act-month" key={month}>
              <header>
                <h2>{title}</h2>
                <p>{list.length === 1 ? '1 actividad' : `${list.length} actividades`}, {fmtKm(sum(list, 'distanceKm'))}, {fmtDuration(sum(list, 'durationMin'))}</p>
              </header>
              <div class="act-heads" aria-hidden="true"><span>Mejor vuelta</span><span>Distancia</span><span>Tiempo</span><span>Vueltas</span><span>Media</span></div>
              <ol>{list.map(row)}</ol>
            </section>
          )
        })}
        </>
      )}
    </section>
    </>
  )
}
