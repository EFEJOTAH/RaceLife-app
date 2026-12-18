import { useEffect, useRef, useState } from 'preact/hooks'
import { listCircuits, listVehicles, saveActivity, saveCircuit, type ActivityInput } from '../../db/repo'
import { fmtLapTime, parseLapRows } from '../../domain/lapTime'
import { distinctSimulators } from '../../domain/taxonomy'
import {
  ACTIVITY_KINDS, CIRCUIT_KINDS, CIRCUIT_KIND_LABEL, KIND_LABEL,
  type Activity, type ActivityKind, type CircuitKind,
} from '../../domain/types'
import { ValidationError } from '../../domain/validate'
import { parseNum, splitMinutes, toMinutes } from '../../lib/format'
import { useLive } from '../session/useLive'
import { getMode } from '../shared/mode'

const today = () => new Date().toLocaleDateString('sv-SE') // AAAA-MM-DD en hora local
const filled = (t: string) => t.trim() !== ''
const messages = (err: unknown) =>
  err instanceof ValidationError ? err.messages : [err instanceof Error ? err.message : 'No se pudo guardar.']

interface Props {
  activity?: Activity
  vehicleId?: string
  circuitId?: string
  onSaved: () => void
  onCancel?: () => void
}

export function ActivityForm({ activity, vehicleId, circuitId, onSaved, onCancel }: Props) {
  const allVehicles = useLive(listVehicles)
  const circuits = useLive(listCircuits)
  const [f, setF] = useState({
    vehicleId: activity?.vehicleId ?? vehicleId ?? '',
    date: activity?.date ?? today(),
    kind: (activity?.kind ?? (circuitId ? 'circuit' : 'road')) as ActivityKind,
    circuitId: activity?.circuitId ?? circuitId ?? '',
    simulator: activity?.simulator ?? '',
    distanceKm: String(activity?.distanceKm ?? ''),
    hours: activity?.durationMin === undefined ? '' : String(splitMinutes(activity.durationMin).hours),
    minutes: activity?.durationMin === undefined ? '' : String(splitMinutes(activity.durationMin).minutes),
    laps: String(activity?.laps ?? ''),
    notes: activity?.notes ?? '',
  })
  const [times, setTimes] = useState<string[]>(activity?.lapTimes?.map(fmtLapTime) ?? [])
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [newKind, setNewKind] = useState<CircuitKind>('circuit')
  const [errors, setErrors] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  // En el móvil el botón Guardar está abajo y los errores arriba: se llevan a la vista.
  const errorsRef = useRef<HTMLUListElement>(null)
  useEffect(() => {
    if (errors.length) {
      errorsRef.current?.scrollIntoView({ block: 'center' })
      errorsRef.current?.focus()
    }
  }, [errors])

  // Si la actividad ya tenía tiempos y se borran todos, las vueltas heredadas se vacían también:
  // no queda un número que ya no corresponde a nada.
  useEffect(() => {
    if (activity?.lapTimes && !times.some(filled)) {
      setF((prev) => (prev.laps === '' ? prev : { ...prev, laps: '' }))
    }
  }, [times])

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

  // Actualización funcional: dos cambios seguidos (p. ej. autocompletar) no se pisan.
  const set = (key: keyof typeof f) => (e: Event) => {
    const value = (e.currentTarget as HTMLInputElement).value
    setF((prev) => ({ ...prev, [key]: value }))
  }

  // Con tiempos, «Vueltas» es su número (campo bloqueado).
  const hasTimes = times.some(filled)
  const lapsShown = hasTimes ? String(times.filter(filled).length) : f.laps

  async function createCircuit() {
    setErrors([])
    try {
      const c = await saveCircuit({ name: newName.trim(), kind: newKind })
      setF((prev) => ({ ...prev, circuitId: c.id }))
      setCreating(false)
      setNewName('')
    } catch (err) {
      setErrors(messages(err))
    }
  }

  async function submit(e: Event) {
    e.preventDefault()
    setBusy(true)
    setErrors([])
    try {
      const { times: lapTimes, errors: rowErrors } = parseLapRows(times)
      if (rowErrors.length) {
        setErrors(rowErrors)
        return
      }
      const input = Object.fromEntries(
        Object.entries({
          id: activity?.id,
          vehicleId: f.vehicleId,
          date: f.date,
          kind: f.kind,
          circuitId: f.circuitId || undefined,
          simulator: vehicles.find((v) => v.id === f.vehicleId)?.type === 'virtual' ? f.simulator.trim() || undefined : undefined,
          distanceKm: parseNum(f.distanceKm),
          durationMin: toMinutes(f.hours, f.minutes),
          laps: lapTimes.length ? lapTimes.length : parseNum(f.laps),
          lapTimes: lapTimes.length ? lapTimes : undefined,
          notes: f.notes.trim() || undefined,
        }).filter(([, v]) => v !== undefined),
      ) as unknown as ActivityInput
      await saveActivity(input)
      onSaved()
    } catch (err) {
      setErrors(messages(err))
    } finally {
      setBusy(false)
    }
  }

  const sortedCircuits = [...circuits].sort((a, b) => a.name.localeCompare(b.name, 'es'))

  return (
    <form class="form" onSubmit={submit}>
      <h1>{activity ? 'Editar actividad' : 'Registrar actividad'}</h1>
      {errors.length > 0 && (
        <ul class="errors" role="alert" ref={errorsRef} tabIndex={-1}>
          {errors.map((m) => <li>{m}</li>)}
        </ul>
      )}
      <label>Vehículo
        <select value={f.vehicleId} onChange={set('vehicleId')} required>
          <option value="" disabled>Elige un vehículo…</option>
          {vehicles.map((v) => <option value={v.id}>{v.make} {v.model}</option>)}
        </select>
      </label>
      <label>Fecha <input type="date" value={f.date} onInput={set('date')} required /></label>
      <label>Tipo
        <select value={f.kind} onChange={set('kind')}>
          {ACTIVITY_KINDS.map((k) => <option value={k}>{KIND_LABEL[k]}</option>)}
        </select>
      </label>

      <label>Circuito o tramo (opcional)
        <select value={f.circuitId} onChange={set('circuitId')}>
          <option value="">Ninguno</option>
          {sortedCircuits.map((c) => <option value={c.id}>{c.name}</option>)}
        </select>
      </label>
      {vehicles.find((v) => v.id === f.vehicleId)?.type === 'virtual' && (
        <label>Simulador
          <input
            value={f.simulator}
            onInput={set('simulator')}
            list="simuladores-actividad"
            maxLength={60}
            autocomplete="off"
            placeholder={circuits.find((c) => c.id === f.circuitId)?.sim ?? 'Assetto Corsa, BeamNG…'}
          />
          <datalist id="simuladores-actividad">
            {distinctSimulators(vehicles, circuits).map((s) => <option value={s} key={s} />)}
          </datalist>
        </label>
      )}
      {creating ? (
        <fieldset class="new-circuit">
          <legend>Nuevo circuito o tramo</legend>
          <label>Nombre
            <input
              value={newName}
              onInput={(e) => setNewName((e.currentTarget as HTMLInputElement).value)}
              // Enter aquí crea el circuito; no debe enviar la actividad entera
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void createCircuit()
                }
              }}
            />
          </label>
          <label>Tipo
            <select value={newKind} onChange={(e) => setNewKind((e.currentTarget as HTMLSelectElement).value as CircuitKind)}>
              {CIRCUIT_KINDS.map((k) => <option value={k}>{CIRCUIT_KIND_LABEL[k]}</option>)}
            </select>
          </label>
          <div class="actions">
            <button type="button" onClick={() => setCreating(false)}>Cancelar</button>
            <button type="button" class="primary" onClick={() => void createCircuit()}>Crear y elegir</button>
          </div>
        </fieldset>
      ) : (
        <button type="button" onClick={() => setCreating(true)}>Crear circuito o tramo</button>
      )}

      <label>Distancia (km) <input inputMode="decimal" autocomplete="off" value={f.distanceKm} onInput={set('distanceKm')} /></label>
      <fieldset class="duration">
        <legend>Duración</legend>
        <label>Horas <input type="number" inputMode="numeric" min="0" value={f.hours} onInput={set('hours')} /></label>
        <label>Minutos <input type="number" inputMode="numeric" min="0" value={f.minutes} onInput={set('minutes')} /></label>
      </fieldset>

      <fieldset class="laps">
        <legend>Tiempo de cada vuelta o pasada</legend>
        {times.map((t, i) => (
          <div class="lap-row" key={i}>
            <label>Vuelta {i + 1}
              {/* Sin inputMode: el teclado decimal de iOS no tiene «:» y no se podría escribir 1:21.456 */}
              <input
                autocomplete="off"
                autocapitalize="off"
                placeholder="1:21.456"
                value={t}
                onInput={(e) => {
                  const value = (e.currentTarget as HTMLInputElement).value
                  setTimes((prev) => prev.map((x, j) => (j === i ? value : x)))
                }}
              />
            </label>
            <button type="button" aria-label={`Quitar la vuelta ${i + 1}`} onClick={() => setTimes((prev) => prev.filter((_, j) => j !== i))}>
              Quitar
            </button>
          </div>
        ))}
        <button type="button" onClick={() => setTimes((prev) => [...prev, ''])}>Añadir vuelta</button>
      </fieldset>

      <label>Vueltas
        <input type="number" inputMode="numeric" min="0" step="1" value={lapsShown} disabled={hasTimes} onInput={set('laps')} />
      </label>
      <label>Notas <textarea value={f.notes} onInput={set('notes')} rows={3} /></label>
      <div class="actions">
        {onCancel && <button type="button" onClick={onCancel} disabled={busy}>Cancelar</button>}
        <button type="submit" class="primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
      </div>
    </form>
  )
}
