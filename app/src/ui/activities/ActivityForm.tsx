import { useState } from 'preact/hooks'
import { listCircuits, listVehicles, saveActivity, saveCircuit, type ActivityInput } from '../../db/repo'
import { fmtLapTime, keepFuel, keepSectors, parseLapRows } from '../../domain/lapTime'
import { distinctSimulators } from '../../domain/taxonomy'
import { ACTIVITY_KINDS, CIRCUIT_KINDS, CIRCUIT_KIND_LABEL, KIND_LABEL, type Activity, type ActivityKind, type CircuitKind } from '../../domain/types'
import { ValidationError } from '../../domain/validate'
import { vehicleName } from '../../domain/vehicleName'
import { isoDay, parseNum, splitMinutes, toMinutes } from '../../lib/format'
import { useLive } from '../session/useLive'
import { Errors, FormActions, given, onEnter, text, useForm } from '../shared/form'
import { getMode } from '../shared/mode'

const filled = (t: string) => t.trim() !== ''

/** Crear un circuito sin salir de la actividad: al guardarlo queda elegido. */
function NewCircuit({ onCreate, onCancel }: { onCreate: (name: string, kind: CircuitKind) => void; onCancel: () => void }) {
  const [name, setName] = useState('')
  const [kind, setKind] = useState<CircuitKind>('circuit')
  const create = () => onCreate(name.trim(), kind)
  return (
    <fieldset class="new-circuit">
      <legend>Nuevo circuito o tramo</legend>
      <label>Nombre <input value={name} onInput={(e) => setName(e.currentTarget.value)} onKeyDown={onEnter(create)} /></label>
      <label>Tipo
        <select value={kind} onChange={(e) => setKind(e.currentTarget.value as CircuitKind)}>
          {CIRCUIT_KINDS.map((k) => <option key={k} value={k}>{CIRCUIT_KIND_LABEL[k]}</option>)}
        </select>
      </label>
      <div class="actions">
        <button type="button" onClick={onCancel}>Cancelar</button>
        <button type="button" class="primary" onClick={create}>Crear y elegir</button>
      </div>
    </fieldset>
  )
}

function LapTimes({ times, onChange }: { times: string[]; onChange: (times: string[]) => void }) {
  return (
    <fieldset class="laps">
      <legend>Tiempo de cada vuelta o pasada</legend>
      {times.map((t, i) => (
        <div class="lap-row" key={i}>
          <label>Vuelta {i + 1}
            {/* Sin inputMode: el teclado decimal de iOS no tiene «:» y no se podría escribir 1:21.456 */}
            <input autocomplete="off" autocapitalize="off" placeholder="1:21.456" value={t} onInput={(e) => onChange(times.with(i, e.currentTarget.value))} />
          </label>
          <button type="button" aria-label={`Quitar la vuelta ${i + 1}`} onClick={() => onChange(times.toSpliced(i, 1))}>Quitar</button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...times, ''])}>Añadir vuelta</button>
    </fieldset>
  )
}

interface Props {
  activity?: Activity
  circuitId?: string
  onSaved: () => void
  onCancel?: () => void
}

export function ActivityForm({ activity, circuitId, onSaved, onCancel }: Props) {
  const allVehicles = useLive(listVehicles)
  const circuits = useLive(listCircuits)
  const spent = activity?.durationMin === undefined ? undefined : splitMinutes(activity.durationMin)
  const { f, set, patch, errors, busy, attempt } = useForm({
    vehicleId: activity?.vehicleId ?? '',
    date: activity?.date ?? isoDay(),
    kind: activity?.kind ?? (circuitId ? 'circuit' : 'road'),
    circuitId: activity?.circuitId ?? circuitId ?? '',
    simulator: activity?.simulator ?? '',
    distanceKm: String(activity?.distanceKm ?? ''),
    hours: String(spent?.hours ?? ''),
    minutes: String(spent?.minutes ?? ''),
    laps: String(activity?.laps ?? ''),
    notes: activity?.notes ?? '',
  })
  const [times, setTimes] = useState<string[]>(activity?.lapTimes?.map(fmtLapTime) ?? [])
  const [creating, setCreating] = useState(false)

  if (!allVehicles || !circuits) return null
  // los coches del modo elegido, más el de la actividad que se está editando
  const mode = getMode()
  const vehicles = allVehicles.filter((v) => v.type === mode || v.id === f.vehicleId)
  if (vehicles.length === 0) {
    return (
      <section>
        <h1>Registrar actividad</h1>
        <p class="empty-state">Primero añade un vehículo en el <a href="#/garaje">Garaje</a>.</p>
      </section>
    )
  }
  const virtual = vehicles.find((v) => v.id === f.vehicleId)?.type === 'virtual'

  // con tiempos, «Vueltas» es su número (campo bloqueado)
  const written = times.filter(filled).length
  const changeTimes = (next: string[]) => {
    setTimes(next)
    // si había tiempos y se borran todos, las vueltas heredadas ya no corresponden a nada
    if (written && !next.some(filled)) patch({ laps: '' })
  }

  const createCircuit = (name: string, kind: CircuitKind) => attempt(async () => {
    const c = await saveCircuit({ name, kind })
    patch({ circuitId: c.id })
    setCreating(false)
  })

  async function submit(e: Event) {
    e.preventDefault()
    const ok = await attempt(async () => {
      const { times: lapTimes, errors: bad } = parseLapRows(times)
      if (bad.length) throw new ValidationError(bad)
      await saveActivity(given({
        ...activity, // lo que aquí no se edita (nombre, velocidad máxima, consumo) se conserva
        vehicleId: f.vehicleId,
        date: f.date,
        kind: f.kind as ActivityKind,
        circuitId: f.circuitId || undefined,
        simulator: virtual ? text(f.simulator) : undefined,
        distanceKm: parseNum(f.distanceKm),
        durationMin: toMinutes(f.hours, f.minutes),
        laps: lapTimes.length || parseNum(f.laps),
        lapTimes: lapTimes.length ? lapTimes : undefined,
        sectors: keepSectors(activity, lapTimes),
        lapFuel: keepFuel(activity, lapTimes),
        notes: text(f.notes),
      }) as ActivityInput)
    })
    if (ok) onSaved()
  }

  return (
    <form class="form" onSubmit={submit}>
      <h1>{activity ? 'Editar actividad' : 'Registrar actividad'}</h1>
      <Errors list={errors} />
      <label>Vehículo
        <select value={f.vehicleId} onChange={set('vehicleId')} required>
          <option value="" disabled>Elige un vehículo…</option>
          {vehicles.map((v) => <option key={v.id} value={v.id}>{vehicleName(v)}</option>)}
        </select>
      </label>
      <label>Fecha <input type="date" value={f.date} onInput={set('date')} required /></label>
      <label>Tipo
        <select value={f.kind} onChange={set('kind')}>
          {ACTIVITY_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
        </select>
      </label>
      <label>Circuito o tramo (opcional)
        <select value={f.circuitId} onChange={set('circuitId')}>
          <option value="">Ninguno</option>
          {[...circuits].sort((a, b) => a.name.localeCompare(b.name, 'es')).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      {virtual && (
        <label>Simulador
          <input value={f.simulator} onInput={set('simulator')} list="simuladores-actividad" maxLength={60} autocomplete="off"
            placeholder={circuits.find((c) => c.id === f.circuitId)?.sim ?? 'Assetto Corsa, BeamNG…'} />
          <datalist id="simuladores-actividad">
            {distinctSimulators(vehicles, circuits).map((s) => <option value={s} key={s} />)}
          </datalist>
        </label>
      )}
      {creating
        ? <NewCircuit onCreate={createCircuit} onCancel={() => setCreating(false)} />
        : <button type="button" onClick={() => setCreating(true)}>Crear circuito o tramo</button>}

      <label>Distancia (km) <input inputMode="decimal" autocomplete="off" value={f.distanceKm} onInput={set('distanceKm')} /></label>
      <fieldset class="duration">
        <legend>Duración</legend>
        <label>Horas <input type="number" inputMode="numeric" min="0" value={f.hours} onInput={set('hours')} /></label>
        <label>Minutos <input type="number" inputMode="numeric" min="0" value={f.minutes} onInput={set('minutes')} /></label>
      </fieldset>
      <LapTimes times={times} onChange={changeTimes} />
      <label>Vueltas
        <input type="number" inputMode="numeric" min="0" step="1" value={written ? String(written) : f.laps} disabled={written > 0} onInput={set('laps')} />
      </label>
      <label>Notas <textarea value={f.notes} onInput={set('notes')} rows={3} /></label>
      <FormActions busy={busy} onCancel={onCancel} />
    </form>
  )
}
