import { useEffect, useMemo, useState } from 'preact/hooks'
import { getPhoto, listCircuits, listVehicles, saveVehicle, type VehicleInput } from '../../db/repo'
import { categoryLabel, distinctCategories, distinctSimulators, distinctSubcategories, normalizeSimulators } from '../../domain/taxonomy'
import { TYPE_LABEL, VEHICLE_TYPES, type Vehicle, type VehicleType } from '../../domain/types'
import { cutoutToPng } from '../../lib/cutout'
import { parseNum } from '../../lib/format'
import { resizePhoto } from '../../lib/image'
import { useLive } from '../session/useLive'
import { Errors, FormActions, given, onEnter, text, useForm } from '../shared/form'
import { getMode } from '../shared/mode'
import { PhotoThumb } from '../shared/PhotoThumb'

const MAX_SIMULATORS = 10

/** Un campo con sugerencias de lo que ya has usado (nada viene creado de fábrica). */
function Suggest({ id, options }: { id: string; options: string[] }) {
  return <datalist id={id}>{options.map((o) => <option value={o} key={o} />)}</datalist>
}

function Simulators({ list, draft, options, onList, onDraft }: { list: string[]; draft: string; options: string[]; onList: (list: string[]) => void; onDraft: (text: string) => void }) {
  const add = () => { onList(normalizeSimulators([...list, draft])); onDraft('') }
  return (
    <fieldset class="sims">
      <legend>Simuladores en los que lo has usado</legend>
      {list.length > 0 && (
        <p class="tags">
          {list.map((s) => (
            <span class="tag virtual" key={s}>
              {s}{' '}
              <button type="button" class="chip-x" aria-label={`Quitar ${s}`} onClick={() => onList(list.filter((x) => x !== s))}>×</button>
            </span>
          ))}
        </p>
      )}
      <div class="lap-row">
        <input value={draft} onInput={(e) => onDraft(e.currentTarget.value)} onKeyDown={onEnter(add)} list="simuladores" placeholder="Assetto Corsa, BeamNG…"
          maxLength={60} autocomplete="off" aria-label="Añadir simulador" />
        <button type="button" onClick={add} disabled={!draft.trim() || list.length >= MAX_SIMULATORS}>Añadir</button>
      </div>
      <Suggest id="simuladores" options={options} />
    </fieldset>
  )
}

/** La foto que se guardará: undefined = la que tiene, null = ninguna, o la nueva (con o sin fondo). */
type NewPhoto = { file?: File; cut?: { bytes: ArrayBuffer; mime: string } } | null | undefined

function PhotoField({ photoId, value, onChange }: { photoId?: string; value: NewPhoto; onChange: (photo: NewPhoto) => void }) {
  const [cutting, setCutting] = useState(false)
  const [error, setError] = useState<string>()
  const url = useMemo(() => {
    const blob = value?.cut ? new Blob([value.cut.bytes], { type: value.cut.mime }) : value?.file
    return blob && URL.createObjectURL(blob)
  }, [value])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  const has = value === null ? false : !!(value || photoId)

  async function removeBackground() {
    setCutting(true)
    setError(undefined)
    try {
      const saved = value?.file || !photoId ? undefined : await getPhoto(photoId)
      const source = value?.file ?? (saved && new Blob([saved.bytes], { type: saved.mime }))
      if (!source) throw new Error('No hay ninguna foto que recortar.')
      onChange({ file: value?.file, cut: await cutoutToPng(source) })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo quitar el fondo.')
    } finally {
      setCutting(false)
    }
  }
  const pick = (e: Event) => {
    const file = (e.currentTarget as HTMLInputElement).files?.[0]
    setError(undefined)
    onChange(file && { file })
  }

  return (
    <div class="photo-field">
      <span>Foto</span>
      {url
        ? <img class={value?.cut ? 'thumb cut-preview' : 'thumb'} src={url} alt={value?.cut ? 'Vista previa del coche sin fondo' : 'Vista previa de la foto nueva'} />
        : has ? <PhotoThumb photoId={photoId} alt="Foto actual" /> : <div class="thumb empty">Sin foto</div>}
      <label class="file-btn">Elegir foto<input type="file" accept="image/*" aria-label="Elegir foto" onChange={pick} /></label>
      {has && (
        <>
          <div class="cut-tools">
            <button type="button" onClick={removeBackground} disabled={cutting}>{cutting ? 'Quitando el fondo…' : value?.cut ? 'Repetir' : 'Quitar fondo y ajustar'}</button>
            {value?.cut && <button type="button" onClick={() => onChange(value.file && { file: value.file })} disabled={cutting}>Deshacer</button>}
            <p class="muted">Deja solo el coche, sin fondo, centrado y con sombra, como en Gran Turismo. Funciona bien con capturas del juego. La primera vez descarga un modelo de unos 44 MB.</p>
            {error && <p class="notice bad" role="alert">{error}</p>}
          </div>
          <button type="button" onClick={() => onChange(null)}>Quitar foto</button>
        </>
      )}
    </div>
  )
}

export function VehicleForm({ vehicle, onDone }: { vehicle?: Vehicle; onDone: () => void }) {
  const { f, set, errors, busy, attempt } = useForm({
    make: vehicle?.make ?? '',
    model: vehicle?.model ?? '',
    year: String(vehicle?.year ?? ''),
    version: vehicle?.version ?? '',
    category: categoryLabel(vehicle?.category),
    subcategory: vehicle?.subcategory ?? '',
    country: vehicle?.country ?? '',
    type: vehicle?.type ?? getMode(),
    powerHp: String(vehicle?.powerHp ?? ''),
    plate: vehicle?.plate ?? '',
    notes: vehicle?.notes ?? '',
  })
  const [simulators, setSimulators] = useState<string[]>(vehicle?.simulators ?? [])
  const [draft, setDraft] = useState('')
  const [photo, setPhoto] = useState<NewPhoto>()
  const used = useLive(async () => ({ vehicles: await listVehicles(), circuits: await listCircuits() })) ?? { vehicles: [], circuits: [] }

  async function submit(e: Event) {
    e.preventDefault()
    const ok = await attempt(async () => {
      const sims = f.type === 'virtual' ? normalizeSimulators([...simulators, draft]) : []
      // la foto y la llave las pone saveVehicle
      const input = given({
        id: vehicle?.id,
        make: f.make.trim(),
        model: f.model.trim(),
        year: parseNum(f.year),
        version: text(f.version),
        category: text(f.category),
        subcategory: text(f.subcategory),
        country: text(f.country)?.toUpperCase(),
        // si se cambia o quita la foto, el crédito de la anterior ya no vale
        photoCredit: photo === undefined ? vehicle?.photoCredit : undefined,
        simulators: sims.length ? sims : undefined,
        type: f.type as VehicleType,
        powerHp: parseNum(f.powerHp),
        plate: text(f.plate),
        notes: text(f.notes),
      }) as VehicleInput
      await saveVehicle(input, photo && (photo.cut ?? (photo.file && await resizePhoto(photo.file))))
    })
    if (ok) onDone()
  }

  return (
    <form class="form" onSubmit={submit}>
      <h1>{vehicle ? 'Editar vehículo' : 'Añadir vehículo'}</h1>
      <Errors list={errors} />
      <label>Marca <input value={f.make} onInput={set('make')} required /></label>
      <label>Modelo <input value={f.model} onInput={set('model')} required /></label>
      <label>Año <input type="number" inputMode="numeric" value={f.year} onInput={set('year')} /></label>
      <label>Versión <input value={f.version} onInput={set('version')} /></label>
      <label>Categoría (la que quieras)
        <input value={f.category} onInput={set('category')} list="categorias" placeholder="Coche, Rally, Drift, GT3…" maxLength={60} autocomplete="off" />
        <Suggest id="categorias" options={distinctCategories(used.vehicles)} />
      </label>
      <label>Subcategoría (opcional)
        <input value={f.subcategory} onInput={set('subcategory')} list="subcategorias" maxLength={60} autocomplete="off" />
        <Suggest id="subcategorias" options={distinctSubcategories(used.vehicles, f.category || undefined)} />
      </label>
      <label>Tipo
        <select value={f.type} onChange={set('type')}>
          {VEHICLE_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
        </select>
      </label>
      <label>País de origen (código de 2 letras, p. ej. IT, JP, ES)
        <input value={f.country} onInput={set('country')} maxLength={2} autocomplete="off" placeholder="IT" />
      </label>
      {f.type === 'virtual' && <Simulators list={simulators} draft={draft} options={distinctSimulators(used.vehicles, used.circuits)} onList={setSimulators} onDraft={setDraft} />}
      <label>Potencia (CV) <input inputMode="decimal" autocomplete="off" value={f.powerHp} onInput={set('powerHp')} /></label>
      <label>Matrícula (opcional) <input value={f.plate} onInput={set('plate')} /></label>
      <label>Notas <textarea value={f.notes} onInput={set('notes')} rows={3} /></label>
      <PhotoField photoId={vehicle?.photoId} value={photo} onChange={setPhoto} />
      <FormActions busy={busy} onCancel={onDone} />
    </form>
  )
}
