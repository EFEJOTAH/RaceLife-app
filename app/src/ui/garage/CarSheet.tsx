// La ficha del coche cuya llave has cogido: foto, datos, cifras y todo lo que se puede hacer con él.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { PhotoCandidate } from '../../circuits/photoSearch'
import { deleteVehicle, saveVehicle, setVehicleKey, type VehicleInput } from '../../db/repo'
import { countryForMake } from '../../domain/countries'
import { isRallyCar, stageCount } from '../../domain/stages'
import { totals } from '../../domain/stats'
import { categoryLabel } from '../../domain/taxonomy'
import { vehicleName } from '../../domain/vehicleName'
import type { Activity, Vehicle } from '../../domain/types'
import { cutoutToPng } from '../../lib/cutout'
import { fmtHours, fmtKm } from '../../lib/format'
import { resizePhoto } from '../../lib/image'
import { gone } from '../../lib/morph'
import { canUseGamePhoto, putGamePhoto } from '../../telemetry/gamePhotos'
import { findKeys, hangKey } from '../../vehicles/keyPhoto'
import { Flag } from '../shared/Flag'
import { PhotoThumb } from '../shared/PhotoThumb'
import { BrandLogo } from './BrandLogo'
import { failed, type Note, type useCarFiller } from './useCarFiller'
import { Notice } from '../shared/Notice'

/** Sube tu foto del coche desde su ficha, sin pasar por «Editar»: antes de guardarla se puede quitar el fondo. */
function PhotoUpload({ car, onNote }: { car: Vehicle; onNote: (n?: Note) => void }) {
  const [file, setFile] = useState<File>()
  const [cut, setCut] = useState<{ bytes: ArrayBuffer; mime: string }>()
  const [busy, setBusy] = useState<string>()
  const url = useMemo(() => (file ? URL.createObjectURL(cut ? new Blob([cut.bytes], { type: cut.mime }) : file) : undefined), [file, cut])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  const close = () => { setFile(undefined); setCut(undefined) }

  async function removeBackground() {
    setBusy('Quitando el fondo…')
    onNote(undefined)
    try {
      setCut(await cutoutToPng(file!))
    } catch (e) {
      onNote(failed(e, 'No se pudo quitar el fondo.'))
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
      onNote({ ok: true, text: 'Foto guardada.' })
      close()
    } catch (e) {
      onNote(failed(e, 'No se pudo guardar la foto.'))
    } finally {
      setBusy(undefined)
    }
  }

  return (
    <>
      <button class="primary" onClick={(e) => (e.currentTarget.nextElementSibling as HTMLInputElement).click()}>Subir foto del coche</button>
      <input style={{ display: 'none' }} type="file" accept="image/*" aria-label="Elegir foto del coche" onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) { setCut(undefined); setFile(f); onNote(undefined) } }} />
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

/** La versión, si dice algo que no esté ya en el modelo o en la categoría. */
function extraVersion(car: Vehicle): string | undefined {
  const version = car.version?.toLowerCase()
  if (!version) return undefined
  const known = [car.model, categoryLabel(car.category)].filter(Boolean).map((x) => x!.toLowerCase())
  return known.some((x) => x.includes(version) || version.includes(x)) ? undefined : car.version
}

interface Props {
  car: Vehicle
  /** sus actividades */
  activities: Activity[]
  stageIds: Set<string>
  topKmh?: number
  filler: ReturnType<typeof useCarFiller>
  overwrite: boolean
  onEdit: () => void
  onClose: () => void
}

/** <dialog> modal: foco, Escape y fondo los pone el navegador. */
export function CarSheet({ car, activities, stageIds, topKmh, filler, overwrite, onEdit, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => ref.current?.showModal(), [])
  const { progress, note, setNote, needKey } = filler
  const t = totals(activities)

  const gamePhoto = () => putGamePhoto(car.id, true).then(
    (ok) => setNote({ ok, text: ok ? 'Puesta la foto del juego.' : 'El juego no tiene foto de este coche.' }),
    () => setNote({ ok: false, text: 'No se pudo leer la foto del juego.' }),
  )
  const remove = () => {
    if (confirm(`¿Borrar ${vehicleName(car)}? Se eliminarán también sus ${activities.length} actividades. No se puede deshacer.`)) void deleteVehicle(car.id)
  }
  const tags = [car.year, car.powerHp && `${car.powerHp} CV`, categoryLabel(car.category), car.subcategory, extraVersion(car)].filter(Boolean)
  return (
    <dialog ref={ref} class="car-sheet" aria-label={vehicleName(car)} onClose={(e) => void gone(e.currentTarget, onClose)} onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}>
      <header>
        <h2><small>{car.make}</small>{car.model}</h2>
        <button onClick={() => ref.current?.close()}>Cerrar</button>
      </header>
      <div class="car-stage">
        <BrandLogo make={car.make} mark />
        <PhotoThumb photoId={car.photoId} alt={vehicleName(car)} />
      </div>
      <p class="car-tags">
        <Flag code={car.country ?? countryForMake(car.make)} />
        {tags.map((x) => <span key={x}>{x}</span>)}
      </p>
      <dl class="car-stats">
        <div><dt>Km</dt><dd>{fmtKm(t.km)}</dd></div>
        <div><dt>Horas</dt><dd>{fmtHours(t.hours)}</dd></div>
        {isRallyCar(car)
          ? <div><dt>Etapas</dt><dd>{stageCount(activities, stageIds)}</dd></div>
          : <div><dt>Vueltas</dt><dd>{activities.reduce((n, a) => n + (a.lapTimes?.length ?? 0), 0)}</dd></div>}
        <div><dt>Vel. máx.</dt><dd>{topKmh ? `${topKmh} km/h` : '—'}</dd></div>
      </dl>
      <div class="actions">
        <PhotoUpload car={car} onNote={setNote} />
        {canUseGamePhoto(car) && <button onClick={gamePhoto}>Foto del juego</button>}
        <button onClick={() => filler.fillData([car], overwrite)} disabled={!!progress}>Autorellenar con IA</button>
        <button onClick={onEdit}>Editar</button>
        <button class="danger" onClick={remove}>Borrar</button>
      </div>
      <KeyChooser car={car} />
      {progress && <p class="notice" role="status">{progress}</p>}
      <Notice msg={note} />
      {needKey && <p class="notice" role="status">Falta tu clave de Groq: cierra esta ficha y pégala arriba.</p>}
    </dialog>
  )
}
