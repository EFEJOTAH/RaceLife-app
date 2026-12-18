import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { getPhoto, listCircuits, listVehicles, saveVehicle, type VehicleInput } from '../../db/repo'
import { categoryLabel, distinctCategories, distinctSimulators, distinctSubcategories, normalizeSimulators } from '../../domain/taxonomy'
import { TYPE_LABEL, VEHICLE_TYPES, type Vehicle, type VehicleType } from '../../domain/types'
import { ValidationError } from '../../domain/validate'
import { parseNum } from '../../lib/format'
import { cutoutToPng } from '../../lib/cutout'
import { resizePhoto } from '../../lib/image'
import { PhotoThumb } from '../shared/PhotoThumb'
import { useLive } from '../session/useLive'
import { getMode } from '../shared/mode'

const txt = (s: string) => s.trim() || undefined

export function VehicleForm({ vehicle, onDone }: { vehicle?: Vehicle; onDone: () => void }) {
  const [f, setF] = useState({
    make: vehicle?.make ?? '',
    model: vehicle?.model ?? '',
    year: String(vehicle?.year ?? ''),
    version: vehicle?.version ?? '',
    category: categoryLabel(vehicle?.category),
    subcategory: vehicle?.subcategory ?? '',
    country: vehicle?.country ?? '',
    type: (vehicle?.type ?? getMode()) as VehicleType,
    powerHp: String(vehicle?.powerHp ?? ''),
    plate: vehicle?.plate ?? '',
    notes: vehicle?.notes ?? '',
  })
  const [simulators, setSimulators] = useState<string[]>(vehicle?.simulators ?? [])
  const [simDraft, setSimDraft] = useState('')
  // Sugerencias: lo que ya has usado en tu garaje y en tus circuitos (nada viene creado de fábrica).
  const all = useLive(async () => ({ vehicles: await listVehicles(), circuits: await listCircuits() }))
  // undefined = conservar la foto actual, null = quitarla, File = sustituirla
  const [photo, setPhoto] = useState<File | null | undefined>(undefined)
  // foto ya recortada con el botón «Quitar fondo y ajustar»: sustituye a la original al guardar
  const [cut, setCut] = useState<{ bytes: ArrayBuffer; mime: string }>()
  const [cutBusy, setCutBusy] = useState(false)
  const [cutError, setCutError] = useState<string>()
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

  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : undefined), [photo])
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])
  const cutUrl = useMemo(() => (cut ? URL.createObjectURL(new Blob([cut.bytes], { type: cut.mime })) : undefined), [cut])
  useEffect(() => () => { if (cutUrl) URL.revokeObjectURL(cutUrl) }, [cutUrl])

  async function removeBackground() {
    setCutBusy(true)
    setCutError(undefined)
    try {
      let source: Blob | undefined = photo instanceof File ? photo : undefined
      if (!source && vehicle?.photoId) {
        const p = await getPhoto(vehicle.photoId)
        if (p) source = new Blob([p.bytes], { type: p.mime })
      }
      if (!source) throw new Error('No hay ninguna foto que recortar.')
      setCut(await cutoutToPng(source))
    } catch (e) {
      setCutError(e instanceof Error ? e.message : 'No se pudo quitar el fondo.')
    } finally {
      setCutBusy(false)
    }
  }

  // Actualización funcional: dos cambios seguidos (p. ej. autocompletar) no se pisan.
  const set = (key: keyof typeof f) => (e: Event) => {
    const value = (e.currentTarget as HTMLInputElement).value
    setF((prev) => ({ ...prev, [key]: value }))
  }

  function addSim() {
    setSimulators((prev) => normalizeSimulators([...prev, simDraft]))
    setSimDraft('')
  }

  async function submit(e: Event) {
    e.preventDefault()
    setBusy(true)
    setErrors([])
    try {
      const input = Object.fromEntries(
        Object.entries({
          id: vehicle?.id,
          make: f.make.trim(),
          model: f.model.trim(),
          year: parseNum(f.year),
          version: txt(f.version),
          category: txt(f.category),
          subcategory: txt(f.subcategory),
          country: txt(f.country)?.toUpperCase(),
          // si se cambia o quita la foto, el crédito de la anterior ya no vale
          photoCredit: photo === undefined ? vehicle?.photoCredit : undefined,
          simulators: f.type === 'virtual' ? (normalizeSimulators([...simulators, simDraft]).length ? normalizeSimulators([...simulators, simDraft]) : undefined) : undefined,
          type: f.type,
          powerHp: parseNum(f.powerHp),
          plate: txt(f.plate),
          notes: txt(f.notes),
        }).filter(([, v]) => v !== undefined),
      ) as VehicleInput
      const newPhoto = cut ?? (photo instanceof File ? await resizePhoto(photo) : photo)
      await saveVehicle(input, newPhoto)
      onDone()
    } catch (err) {
      setErrors(err instanceof ValidationError ? err.messages : [err instanceof Error ? err.message : 'No se pudo guardar.'])
    } finally {
      setBusy(false)
    }
  }

  return (
    <form class="form" onSubmit={submit}>
      <h1>{vehicle ? 'Editar vehículo' : 'Añadir vehículo'}</h1>
      {errors.length > 0 && (
        <ul class="errors" role="alert" ref={errorsRef} tabIndex={-1}>
          {errors.map((m) => <li>{m}</li>)}
        </ul>
      )}
      <label>Marca <input value={f.make} onInput={set('make')} required /></label>
      <label>Modelo <input value={f.model} onInput={set('model')} required /></label>
      <label>Año <input type="number" inputMode="numeric" value={f.year} onInput={set('year')} /></label>
      <label>Versión <input value={f.version} onInput={set('version')} /></label>
      <label>Categoría (la que quieras)
        <input value={f.category} onInput={set('category')} list="categorias" placeholder="Coche, Rally, Drift, GT3…" maxLength={60} autocomplete="off" />
        <datalist id="categorias">
          {distinctCategories(all?.vehicles ?? []).map((c) => <option value={c} key={c} />)}
        </datalist>
      </label>
      <label>Subcategoría (opcional)
        <input value={f.subcategory} onInput={set('subcategory')} list="subcategorias" maxLength={60} autocomplete="off" />
        <datalist id="subcategorias">
          {distinctSubcategories(all?.vehicles ?? [], f.category || undefined).map((c) => <option value={c} key={c} />)}
        </datalist>
      </label>
      <label>Tipo
        <select value={f.type} onChange={set('type')}>
          {VEHICLE_TYPES.map((t) => <option value={t}>{TYPE_LABEL[t]}</option>)}
        </select>
      </label>
      <label>País de origen (código de 2 letras, p. ej. IT, JP, ES)
        <input value={f.country} onInput={set('country')} maxLength={2} autocomplete="off" placeholder="IT" />
      </label>
      {f.type === 'virtual' && (
        <fieldset class="sims">
          <legend>Simuladores en los que lo has usado</legend>
          {simulators.length > 0 && (
            <p class="tags">
              {simulators.map((s) => (
                <span class="tag virtual" key={s}>
                  {s}{' '}
                  <button type="button" class="chip-x" aria-label={`Quitar ${s}`} onClick={() => setSimulators((prev) => prev.filter((x) => x !== s))}>×</button>
                </span>
              ))}
            </p>
          )}
          <div class="lap-row">
            <input
              value={simDraft}
              onInput={(e) => setSimDraft((e.currentTarget as HTMLInputElement).value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addSim()
                }
              }}
              list="simuladores"
              placeholder="Assetto Corsa, BeamNG…"
              maxLength={60}
              autocomplete="off"
              aria-label="Añadir simulador"
            />
            <button type="button" onClick={addSim} disabled={!simDraft.trim() || simulators.length >= 10}>Añadir</button>
          </div>
          <datalist id="simuladores">
            {distinctSimulators(all?.vehicles ?? [], all?.circuits ?? []).map((c) => <option value={c} key={c} />)}
          </datalist>
        </fieldset>
      )}
      <label>Potencia (CV) <input inputMode="decimal" autocomplete="off" value={f.powerHp} onInput={set('powerHp')} /></label>
      <label>Matrícula (opcional) <input value={f.plate} onInput={set('plate')} /></label>
      <label>Notas <textarea value={f.notes} onInput={set('notes')} rows={3} /></label>

      <div class="photo-field">
        <span>Foto</span>
        {cutUrl ? (
          <img class="thumb cut-preview" src={cutUrl} alt="Vista previa del coche sin fondo" />
        ) : preview ? (
          <img class="thumb" src={preview} alt="Vista previa de la foto nueva" />
        ) : photo === null ? (
          <div class="thumb empty">Sin foto</div>
        ) : (
          <PhotoThumb photoId={vehicle?.photoId} alt="Foto actual" />
        )}
        <input
          type="file"
          accept="image/*"
          aria-label="Elegir foto"
          onChange={(e) => {
            setCut(undefined)
            setCutError(undefined)
            setPhoto((e.currentTarget as HTMLInputElement).files?.[0] ?? undefined)
          }}
        />
        {photo !== null && (photo instanceof File || (vehicle?.photoId && photo === undefined)) && (
          <div class="cut-tools">
            <button type="button" onClick={removeBackground} disabled={cutBusy}>
              {cutBusy ? 'Quitando el fondo…' : cut ? 'Repetir' : 'Quitar fondo y ajustar'}
            </button>
            {cut && <button type="button" onClick={() => setCut(undefined)} disabled={cutBusy}>Deshacer</button>}
            <p class="muted">
              Deja solo el coche, sin fondo, centrado y con sombra, como en Gran Turismo. Funciona bien con capturas del juego. La primera vez
              descarga un modelo de unos 44 MB.
            </p>
            {cutError && <p class="notice bad" role="alert">{cutError}</p>}
          </div>
        )}
        {(vehicle?.photoId || photo) && photo !== null && (
          <button type="button" onClick={() => setPhoto(null)}>Quitar foto</button>
        )}
      </div>

      <div class="actions">
        <button type="button" onClick={onDone} disabled={busy}>Cancelar</button>
        <button type="submit" class="primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
      </div>
    </form>
  )
}
