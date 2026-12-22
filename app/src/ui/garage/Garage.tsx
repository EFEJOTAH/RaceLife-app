import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import { describeRealCar, describeVehicle, testKey } from '../../ai/groq'
import { findCarText } from '../../lib/wiki'
import { adjustVehicleData, type SpecsDeps } from '../../vehicles/specs'
import { getGroqKey, setGroqKey } from '../../ai/key'
import { deleteVehicle, listActivities, listAllLapTraces, listCircuits, listVehicles, saveVehicle, type VehicleInput } from '../../db/repo'
import { matchesName } from '../../domain/search'
import { topSpeedKmh } from '../../domain/speed'
import { isRallyCar, stageCircuitIds, stageCount } from '../../domain/stages'
import { countryForMake } from '../../domain/countries'
import { findCarImage } from '../../lib/commons'
import { cutoutToPng } from '../../lib/cutout'
import { blobToPng, resizePhoto } from '../../lib/image'
import { enrichVehicle, type EnrichDeps } from '../../vehicles/enrich'
import { findKeys, hangKey } from '../../vehicles/keyPhoto'
import { setVehicleKey } from '../../db/repo'
import type { PhotoCandidate } from '../../circuits/photoSearch'
import { BrandLogo } from './BrandLogo'
import { Chips } from '../shared/Chips'
import { SearchBox } from '../shared/SearchBox'
import { Flag } from '../shared/Flag'
import { KeyCabinet } from './KeyCabinet'
import { totals } from '../../domain/stats'
import { categoryLabel, distinctCategories, distinctSimulators, distinctSubcategories, vehicleMatches, type VehicleFilter } from '../../domain/taxonomy'
import type { Vehicle } from '../../domain/types'
import { fmtHours, fmtKm } from '../../lib/format'
import { PhotoThumb } from '../shared/PhotoThumb'
import { useLive } from '../session/useLive'
import { VehicleForm } from './VehicleForm'
import { canUseGamePhoto, putGamePhoto } from '../../telemetry/gamePhotos'
import { byMode } from '../../domain/mode'
import { getMode } from '../shared/mode'

/** La ficha del coche cuya llave has cogido. <dialog> modal: foco, Escape y fondo los pone el navegador. */
function CarSheet({ make, model, onClose, children }: { make: string; model: string; onClose: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => ref.current?.showModal(), [])
  return (
    <dialog ref={ref} class="car-sheet" aria-label={`${make} ${model}`} onClose={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <header>
        <h2>{make}: <em>{model}</em></h2>
        <button onClick={onClose}>Cerrar</button>
      </header>
      {children}
    </dialog>
  )
}

/** Sube tu foto del coche desde su ficha, sin pasar por «Editar»: antes de guardarla se puede quitar el fondo. */
function PhotoUpload({ car, onMessage }: { car: Vehicle; onMessage: (m?: string) => void }) {
  const [file, setFile] = useState<File>()
  const [cut, setCut] = useState<{ bytes: ArrayBuffer; mime: string }>()
  const [busy, setBusy] = useState<string>()
  const url = useMemo(() => (file ? URL.createObjectURL(cut ? new Blob([cut.bytes], { type: cut.mime }) : file) : undefined), [file, cut])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  const close = () => { setFile(undefined); setCut(undefined) }

  async function removeBackground() {
    setBusy('Quitando el fondo…')
    onMessage(undefined)
    try {
      setCut(await cutoutToPng(file!))
    } catch (e) {
      onMessage(e instanceof Error ? e.message : 'No se pudo quitar el fondo.')
    } finally {
      setBusy(undefined)
    }
  }
  async function save() {
    setBusy('Guardando…')
    try {
      // lo que no es dato del coche (foto, crédito de la foto, llave, sello) lo recalcula saveVehicle
      const input = Object.fromEntries(Object.entries(car).filter(([k]) => !['photoId', 'photoCredit', 'keyPhotoId', 'updatedAt'].includes(k))) as unknown as VehicleInput
      await saveVehicle(input, cut ?? (await resizePhoto(file!)))
      onMessage('Foto guardada.')
      close()
    } catch (e) {
      onMessage(e instanceof Error ? e.message : 'No se pudo guardar la foto.')
    } finally {
      setBusy(undefined)
    }
  }

  return (
    <>
      <button class="primary" onClick={(e) => (e.currentTarget.nextElementSibling as HTMLInputElement).click()}>Subir foto del coche</button>
      <input style={{ display: 'none' }} type="file" accept="image/*" aria-label="Elegir foto del coche" onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) { setCut(undefined); setFile(f); onMessage(undefined) } }} />
      {file && (
        <div class="photo-pending" style={{ flexBasis: '100%' }}>
          <img class="thumb" src={url} alt={cut ? 'Vista previa del coche sin fondo' : 'Vista previa de la foto nueva'} />
          <div class="actions">
            <button class="primary" onClick={save} disabled={!!busy}>{busy === 'Guardando…' ? busy : 'Guardar foto'}</button>
            {cut ? <button onClick={() => setCut(undefined)} disabled={!!busy}>Volver a la original</button> : <button onClick={removeBackground} disabled={!!busy}>{busy === 'Quitando el fondo…' ? busy : 'Quitar fondo'}</button>}
            <button onClick={close} disabled={!!busy}>Cancelar</button>
          </div>
          {!cut && <p class="muted">«Quitar fondo» deja solo el coche, centrado y con sombra. La primera vez descarga un modelo de unos 44 MB.</p>}
        </div>
      )}
    </>
  )
}

/** La llave de este coche: la dibujada de su marca y año, o una foto real (de internet, en la app de Windows). */
function KeyChooser({ car }: { car: Vehicle }) {
  const [options, setOptions] = useState<PhotoCandidate[]>()
  const [status, setStatus] = useState<string>()

  async function run(label: string, task: () => Promise<unknown>) {
    setStatus(label)
    try {
      await task()
      setStatus(undefined)
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'No se pudo.')
    }
  }
  const search = () =>
    run('Buscando llaves…', async () => {
      const found = await findKeys(car)
      if (!found.length) throw new Error('No se han encontrado fotos de esa llave.')
      setOptions(found.slice(0, 12))
    })
  const hang = (source: PhotoCandidate | Blob) =>
    run('Recortando la llave…', async () => {
      await hangKey(car.id, source)
      setOptions(undefined)
    })

  return (
    <div class="key-chooser">
      <div class="actions">
        {window.petrolImages && <button onClick={search}>Buscar foto real</button>}
        {car.keyPhotoId ? <button onClick={() => setVehicleKey(car.id, null)}>Volver a la dibujada</button> : null}
      </div>
      {status && <p class="notice" role="status">{status}</p>}
      {options && (
        <ul>
          {options.map((o) => (
            <li key={o.url}>
              <button aria-label={`Usar esta llave: ${o.title ?? 'sin título'}`} onClick={() => hang(o)}>
                <img src={o.thumb ?? o.url} alt="" loading="lazy" referrerpolicy="no-referrer" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function Garage() {
  const allVehicles = useLive(listVehicles)
  const allActivities = useLive(listActivities)
  const circuits = useLive(listCircuits)
  const traces = useLive(listAllLapTraces)
  const [filter, setFilter] = useState<VehicleFilter>({})
  const [query, setQuery] = useState('')
  const [progress, setProgress] = useState<string>()
  const [done, setDone] = useState<string>()
  const [noBg, setNoBg] = useState(true)
  const [redo, setRedo] = useState(false)
  const [fix, setFix] = useState(false)
  const [needKey, setNeedKey] = useState(false)
  const [keyText, setKeyText] = useState('')
  const [editing, setEditing] = useState<Vehicle | 'new' | null>(null)
  const [picked, setPicked] = useState<string>()

  const mode = getMode()
  useEffect(() => { setFilter({}); setPicked(undefined) }, [mode])

  if (!allVehicles || !allActivities || !circuits || !traces) return null
  const { vehicles, activities } = byMode(mode, allVehicles, allActivities, circuits)
  const stageIds = stageCircuitIds(circuits)
  if (editing) {
    return <VehicleForm vehicle={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />
  }

  // Completa banderas y fotos libres de Wikimedia (con la IA de Groq para afinar la búsqueda, si hay clave).
  async function completeAll() {
    if (progress || !vehicles) return
    setDone(undefined)
    const key = await getGroqKey()
    const deps: EnrichDeps = {
      describe: key ? (v) => describeVehicle({ make: v.make, model: v.model, year: v.year, version: v.version }, key.key, key.model) : undefined,
      findImage: (q) => findCarImage(q),
      // sin fondo si se pide; si el modelo no se puede usar (p. ej. sin conexión la primera vez), PNG normal
      toPng: (b) => (noBg ? cutoutToPng(b).catch(() => blobToPng(b)) : blobToPng(b)),
      save: (input, photo) => saveVehicle(input as unknown as VehicleInput, photo),
    }
    let photos = 0
    let countries = 0
    const todo = vehicles.filter((v) => !v.photoId || !v.country || (redo && !!v.photoCredit))
    try {
      for (const [i, v] of todo.entries()) {
        setProgress(`Completando ${i + 1} de ${todo.length}: ${v.make} ${v.model}…`)
        const r = await enrichVehicle(v, deps, { redo })
        if (r.photo) photos++
        if (r.country) countries++
        if (!v.photoId || (redo && v.photoCredit)) await new Promise((res) => setTimeout(res, 1100)) // sin prisas con Wikimedia
      }
      setDone(todo.length === 0 ? 'Todos tus vehículos ya tienen foto y país.' : `Listo: ${photos} fotos y ${countries} países añadidos.`)
    } catch (e) {
      setDone(e instanceof Error ? e.message : 'No se pudo completar.')
    } finally {
      setProgress(undefined)
    }
  }

  // Ajusta potencia, categoría y país de los coches reales con el texto de Wikipedia de su modelo y año, interpretado por la IA de Groq.
  async function adjustReal(only?: Vehicle) {
    if (progress || !vehicles) return
    setDone(undefined)
    const key = await getGroqKey()
    if (!key) {
      setNeedKey(true) // sin clave no hay IA: se pide aquí mismo
      return
    }
    const deps: SpecsDeps = {
      findText: (q) => findCarText(q),
      describe: (v, text) => describeRealCar({ make: v.make, model: v.model, year: v.year, version: v.version, simulators: v.simulators }, text, key.key, key.model),
      save: (input) => saveVehicle(input as unknown as VehicleInput),
    }
    const todo = only ? [only] : vehicles
    let changed = 0
    let noText = 0
    let aiFailed = 0
    try {
      for (const [i, v] of todo.entries()) {
        setProgress(`Ajustando ${i + 1} de ${todo.length}: ${v.make} ${v.model}…`)
        const r = await adjustVehicleData(v, deps, { overwrite: fix })
        if (r.fields.length) changed++
        if (r.reason === 'no-text') noText++
        if (r.reason === 'ai') aiFailed++
        if (r.reason !== 'complete') await new Promise((res) => setTimeout(res, 1100)) // sin prisas con Wikipedia
      }
      setDone(
        todo.length === 0
          ? 'No tienes coches en el garaje.'
          : `Listo: ${changed} coches ajustados` + (noText ? `, ${noText} sin información en Wikipedia` : '') + (aiFailed ? `, ${aiFailed} con la IA sin respuesta (revisa tu clave o el límite)` : '') + '.',
      )
    } catch (e) {
      setDone(e instanceof Error ? e.message : 'No se pudo ajustar.')
    } finally {
      setProgress(undefined)
    }
  }

  async function remove(v: Vehicle) {
    const n = activities!.filter((a) => a.vehicleId === v.id).length
    const msg = `¿Borrar ${v.make} ${v.model}? Se eliminarán también sus ${n} actividades. No se puede deshacer.`
    if (confirm(msg)) await deleteVehicle(v.id)
  }

  const all = totals(activities)
  const shown = vehicles.filter((v) => vehicleMatches(v, filter) && matchesName(`${v.make} ${v.model} ${v.version ?? ''}`, query))

  const car = vehicles.find((v) => v.id === picked)
  const mine = car ? activities.filter((a) => a.vehicleId === car.id) : []
  const t = totals(mine)
  const top = car && topSpeedKmh(car.id, mine, traces)

  return (
    <section class="gx">
      <header class="gx-hero">
        <div class="gx-title">
          <h1>Garaje</h1>
          <p class="gx-sub">Tu colección</p>
        </div>
        <dl class="gx-stats">
          <div><dt>Vehículos</dt><dd>{vehicles.length}</dd></div>
          <div><dt>Distancia</dt><dd>{fmtKm(all.km)}</dd></div>
          <div><dt>Tiempo</dt><dd>{fmtHours(all.hours)}</dd></div>
          <div><dt>Actividades</dt><dd>{all.count}</dd></div>
        </dl>
        <div class="actions gx-actions">
          {vehicles.length > 0 && <button onClick={completeAll} disabled={!!progress}>{progress ? 'Completando…' : 'Completar fotos y banderas'}</button>}
          {vehicles.length > 0 && <button onClick={() => adjustReal()} disabled={!!progress}>Ajustar datos con IA</button>}
          <button class="primary" onClick={() => setEditing('new')}>Añadir vehículo</button>
        </div>
      </header>
      {vehicles.length > 0 && (
        <details class="gx-options">
          <summary>Opciones de fotos e IA</summary>
          <div class="photo-options">
            <label class="check"><input type="checkbox" checked={noBg} onChange={(e) => setNoBg((e.currentTarget as HTMLInputElement).checked)} /> Quitar el fondo (PNG transparente; la primera vez descarga un modelo de unos 44 MB)</label>
            <label class="check"><input type="checkbox" checked={fix} onChange={(e) => setFix((e.currentTarget as HTMLInputElement).checked)} /> Al ajustar con IA, corregir también los datos que ya tienes (si no, solo se rellenan los que faltan)</label>
            <label class="check"><input type="checkbox" checked={redo} onChange={(e) => setRedo((e.currentTarget as HTMLInputElement).checked)} /> Rehacer también las fotos descargadas antes</label>
          </div>
        </details>
      )}
      {needKey && (
        <form
          class="notice gx-key"
          onSubmit={async (e) => {
            e.preventDefault()
            try {
              const { model } = await testKey(keyText.replace(/\s+/g, ''))
              await setGroqKey(keyText, model)
              setNeedKey(false)
              setKeyText('')
              setDone('Clave guardada. Pulsa otra vez «Autorellenar con IA».')
            } catch (err) {
              setDone(err instanceof Error ? err.message : 'No se pudo comprobar la clave.')
            }
          }}
        >
          <b>Falta tu clave de Groq</b>: sin ella la IA no puede reconocer el coche ni rellenar sus datos. Pégala aquí (es gratis en console.groq.com) y se guarda solo en este dispositivo.
          <span class="gx-key-row">
            <input type="password" value={keyText} onInput={(e) => setKeyText((e.currentTarget as HTMLInputElement).value)} placeholder="gsk_…" aria-label="Clave de Groq" />
            <button class="primary" type="submit" disabled={!keyText.trim()}>Guardar clave</button>
          </span>
        </form>
      )}
      {progress && <p class="notice" role="status">{progress} Las fotos son de Wikimedia Commons (licencia libre).</p>}
      {done && <p class="notice ok" role="status">{done}</p>}
      {vehicles.length > 0 && <SearchBox value={query} onInput={setQuery} label="Buscar un coche por nombre" />}
      {vehicles.length > 0 && (
        <div class="filters-chips" aria-label="Filtrar el garaje">
          <Chips label="Categoría" options={distinctCategories(vehicles)} value={filter.category} onChange={(v) => setFilter({ ...filter, category: v, subcategory: undefined })} />
          <Chips label="Subcategoría" options={distinctSubcategories(vehicles, filter.category)} value={filter.subcategory} onChange={(v) => setFilter({ ...filter, subcategory: v })} />
          <Chips label="Simulador" options={distinctSimulators(vehicles, [])} value={filter.simulator} onChange={(v) => setFilter({ ...filter, simulator: v })} />
        </div>
      )}
      {vehicles.length === 0 ? (
        <p class="empty-state">Aún no tienes vehículos.<button class="primary cta" onClick={() => setEditing('new')}>Añadir tu primer vehículo</button></p>
      ) : shown.length === 0 ? (
        <p class="empty-state">
          Ningún vehículo coincide con el filtro. <button onClick={() => { setFilter({}); setQuery('') }}>Quitar filtros</button>
        </p>
      ) : (
        <KeyCabinet vehicles={shown} all={vehicles} picked={picked} onPick={(v) => setPicked(v.id)} />
      )}
      {car && (
        <CarSheet key={car.id} make={car.make} model={car.model} onClose={() => setPicked(undefined)}>
          <div class="car-stage">
            <BrandLogo make={car.make} mark />
            <PhotoThumb photoId={car.photoId} alt={`${car.make} ${car.model}`} />
          </div>
          <p class="car-tags">
            <Flag code={car.country ?? countryForMake(car.make)} />
            {car.year ? <span>{car.year}</span> : null}
            {car.powerHp ? <span>{car.powerHp} CV</span> : null}
            {categoryLabel(car.category) && <span>{categoryLabel(car.category)}</span>}
            {car.subcategory && <span>{car.subcategory}</span>}
            {car.version && ![car.model, categoryLabel(car.category) ?? ''].filter(Boolean).some((x) => x.toLowerCase().includes(car.version!.toLowerCase()) || car.version!.toLowerCase().includes(x.toLowerCase())) && <span>{car.version}</span>}
          </p>
          <dl class="car-stats">
            <div><dt>Km</dt><dd>{fmtKm(t.km)}</dd></div>
            <div><dt>Horas</dt><dd>{fmtHours(t.hours)}</dd></div>
            {isRallyCar(car) ? <div><dt>Etapas</dt><dd>{stageCount(mine, stageIds)}</dd></div> : <div><dt>Vueltas</dt><dd>{mine.flatMap((a) => a.lapTimes ?? []).length}</dd></div>}
            <div><dt>Vel. máx.</dt><dd>{top ? `${top} km/h` : '—'}</dd></div>
          </dl>
          <div class="actions">
            <PhotoUpload car={car} onMessage={setDone} />
            {canUseGamePhoto(car) && <button onClick={() => putGamePhoto(car.id, true).then((ok) => setDone(ok ? 'Puesta la foto del juego.' : 'El juego no tiene foto de este coche.'), () => setDone('No se pudo leer la foto del juego.'))}>Foto del juego</button>}
            <button onClick={() => adjustReal(car)} disabled={!!progress}>Autorellenar con IA</button>
            <button onClick={() => { setPicked(undefined); setEditing(car) }}>Editar</button>
            <button class="danger" onClick={() => remove(car)}>Borrar</button>
          </div>
          <KeyChooser car={car} />
          {progress && <p class="notice" role="status">{progress}</p>}
          {done && <p class="notice ok" role="status">{done}</p>}
          {needKey && <p class="notice" role="status">Falta tu clave de Groq: cierra esta ficha y pégala arriba.</p>}
        </CarSheet>
      )}
    </section>
  )
}
