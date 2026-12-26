// Garaje: el armario de llaves con todos tus coches, sus filtros y las ayudas para completarlos.
import { useEffect, useState } from 'preact/hooks'
import { testKey } from '../../ai/groq'
import { setGroqKey } from '../../ai/key'
import { listActivities, listAllLapTraces, listCircuits, listVehicles } from '../../db/repo'
import { byMode } from '../../domain/mode'
import { matchesName } from '../../domain/search'
import { topSpeedKmh } from '../../domain/speed'
import { stageCircuitIds } from '../../domain/stages'
import { totals } from '../../domain/stats'
import { distinctCategories, distinctSimulators, distinctSubcategories, vehicleMatches, type VehicleFilter } from '../../domain/taxonomy'
import type { Vehicle } from '../../domain/types'
import { fmtHours, fmtKm } from '../../lib/format'
import { Pick } from '../shared/Pick'
import { SearchBox } from '../shared/SearchBox'
import { getMode } from '../shared/mode'
import { useLive } from '../session/useLive'
import { CarSheet } from './CarSheet'
import { KeyCabinet } from './KeyCabinet'
import { enter, leave } from '../../lib/morph'
import { failed, useCarFiller, type Note } from './useCarFiller'
import { VehicleForm } from './VehicleForm'
import { Notice } from '../shared/Notice'

/** Sin clave la IA no puede reconocer el coche: se pide aquí mismo y se comprueba antes de guardarla. */
function KeyForm({ onNote, onSaved }: { onNote: (n: Note) => void; onSaved: () => void }) {
  const [text, setText] = useState('')
  const save = async (e: Event) => {
    e.preventDefault()
    try {
      const { model } = await testKey(text.replace(/\s+/g, ''))
      await setGroqKey(text, model)
      onNote({ ok: true, text: 'Clave guardada. Pulsa otra vez «Ajustar datos con IA».' })
      onSaved()
    } catch (err) {
      onNote(failed(err, 'No se pudo comprobar la clave.'))
    }
  }
  return (
    <form class="notice gx-key" onSubmit={save}>
      <b>Falta tu clave de Groq</b>: sin ella la IA no puede reconocer el coche ni rellenar sus datos. Pégala aquí (es gratis en console.groq.com) y se guarda solo en este dispositivo.
      <span class="gx-key-row">
        <input type="password" value={text} onInput={(e) => setText(e.currentTarget.value)} placeholder="gsk_…" aria-label="Clave de Groq" />
        <button class="primary" type="submit" disabled={!text.trim()}>Guardar clave</button>
      </span>
    </form>
  )
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: (on: boolean) => void; children: string }) {
  return <label class="check"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.currentTarget.checked)} /> {children}</label>
}

export function Garage() {
  const allVehicles = useLive(listVehicles)
  const allActivities = useLive(listActivities)
  const circuits = useLive(listCircuits)
  const traces = useLive(listAllLapTraces)
  const [filter, setFilter] = useState<VehicleFilter>({})
  const [query, setQuery] = useState('')
  const [cut, setCut] = useState(true)
  const [redo, setRedo] = useState(false)
  const [overwrite, setOverwrite] = useState(false)
  const [editing, setEditing] = useState<Vehicle | 'new' | null>(null)
  const [picked, setPicked] = useState<string>()
  const edit = (what: Vehicle | 'new') => void enter(() => { setPicked(undefined); setEditing(what) })
  const filler = useCarFiller()
  const { progress, note, needKey } = filler

  const mode = getMode()
  useEffect(() => { setFilter({}); setPicked(undefined) }, [mode])

  if (!allVehicles || !allActivities || !circuits || !traces) return null
  if (editing) return <VehicleForm vehicle={editing === 'new' ? undefined : editing} onDone={() => void leave(() => setEditing(null))} />

  const { vehicles, activities } = byMode(mode, allVehicles, allActivities, circuits)
  const all = totals(activities)
  const any = vehicles.length > 0
  const shown = vehicles.filter((v) => vehicleMatches(v, filter) && matchesName(`${v.make} ${v.model} ${v.version ?? ''}`, query))
  const car = vehicles.find((v) => v.id === picked)
  const mine = car ? activities.filter((a) => a.vehicleId === car.id) : []

  return (
    <section class="gx">
      <header class="gx-hero">
        <div>
          <h1>Garaje</h1>
          <p>
            <b>{vehicles.length}</b> {vehicles.length === 1 ? 'vehículo' : 'vehículos'}, <b>{fmtKm(all.km)}</b> y <b>{fmtHours(all.hours)}</b> al volante en <b>{all.count}</b> {all.count === 1 ? 'actividad' : 'actividades'}
          </p>
        </div>
        <div class="actions">
          {any && <button onClick={() => filler.addPhotos(vehicles, { cut, redo })} disabled={!!progress}>{progress ? 'Completando…' : 'Completar fotos y banderas'}</button>}
          {any && <button onClick={() => filler.fillData(vehicles, overwrite)} disabled={!!progress}>Ajustar datos con IA</button>}
          <button class="primary" onClick={() => edit('new')}>Añadir vehículo</button>
        </div>
      </header>
      {any && (
        <details class="gx-options">
          <summary>Opciones de fotos e IA</summary>
          <div class="photo-options">
            <Check checked={cut} onChange={setCut}>Quitar el fondo (PNG transparente; la primera vez descarga un modelo de unos 44 MB)</Check>
            <Check checked={overwrite} onChange={setOverwrite}>Al ajustar con IA, corregir también los datos que ya tienes (si no, solo se rellenan los que faltan)</Check>
            <Check checked={redo} onChange={setRedo}>Rehacer también las fotos descargadas antes</Check>
          </div>
        </details>
      )}
      {needKey && <KeyForm onNote={filler.setNote} onSaved={() => filler.setNeedKey(false)} />}
      {progress && <p class="notice" role="status">{progress} Las fotos son de Wikimedia Commons (licencia libre).</p>}
      <Notice msg={note} />
      {any && (
        <div class="filters" role="group" aria-label="Filtrar el garaje">
          <SearchBox value={query} onInput={setQuery} label="Buscar un coche por nombre" />
          <Pick label="Categoría" all="Todas" options={distinctCategories(vehicles)} value={filter.category} onChange={(v) => setFilter({ ...filter, category: v, subcategory: undefined })} />
          <Pick label="Subcategoría" all="Todas" options={distinctSubcategories(vehicles, filter.category)} value={filter.subcategory} onChange={(v) => setFilter({ ...filter, subcategory: v })} />
          <Pick label="Simulador" all="Todos" options={distinctSimulators(vehicles, [])} value={filter.simulator} onChange={(v) => setFilter({ ...filter, simulator: v })} />
        </div>
      )}
      {!any ? (
        <p class="empty-state">Aún no tienes vehículos.<button class="primary cta" onClick={() => edit('new')}>Añadir tu primer vehículo</button></p>
      ) : shown.length === 0 ? (
        <p class="empty-state">
          Ningún vehículo coincide con el filtro. <button onClick={() => { setFilter({}); setQuery('') }}>Quitar filtros</button>
        </p>
      ) : (
        <KeyCabinet vehicles={shown} all={vehicles} picked={picked} onPick={(v) => setPicked(v.id)} />
      )}
      {car && (
        <CarSheet
          key={car.id} car={car} activities={mine} stageIds={stageCircuitIds(circuits)} topKmh={topSpeedKmh(car.id, mine, traces)} filler={filler} overwrite={overwrite}
          onEdit={() => edit(car)} onClose={() => setPicked(undefined)}
        />
      )}
    </section>
  )
}
