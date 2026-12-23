// La imagen y el mapa de un circuito, con todo lo que los cambia: subir una foto, la del juego, las de internet y los datos con IA.
import { useEffect, useRef, useState } from 'preact/hooks'
import { fillCircuitData, putCircuitPhoto } from '../../circuits/autoFill'
import type { PhotoCandidate } from '../../circuits/photoSearch'
import { setCircuitImage } from '../../db/repo'
import type { Circuit } from '../../domain/types'
import { resizePhoto } from '../../lib/image'
import { canUseTrackPhoto, putTrackPhoto } from '../../telemetry/gamePhotos'
import { PhotoThumb } from '../shared/PhotoThumb'
import { TrackMap } from './TrackMap'
import { Notice } from '../shared/Notice'

const textOf = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback)

export function CircuitPicture({ circuit: live, onFindMap }: { circuit: Circuit; onFindMap: () => void }) {
  const [saving, setSaving] = useState(false)
  // la foto elegida se enseña antes de guardarla: no se guarda hasta pulsar «Guardar»
  const [pending, setPending] = useState<{ file: File; url: string }>()
  useEffect(() => () => { if (pending) URL.revokeObjectURL(pending.url) }, [pending])
  const [searching, setSearching] = useState<'photo' | 'data'>()
  const [note, setNote] = useState<{ ok: boolean; text: string }>()
  // las fotos ya encontradas, para poder pedir «otra»
  const found = useRef<{ list: PhotoCandidate[]; next: number } | undefined>(undefined)

  /** Una búsqueda cada vez, con su aviso al acabar o al fallar. */
  async function search(what: 'photo' | 'data', run: () => Promise<{ ok: boolean; text: string }>, failed: string) {
    setSearching(what)
    setNote(undefined)
    setNote(await run().catch((err) => ({ ok: false, text: textOf(err, failed) })))
    setSearching(undefined)
  }

  /** Busca fotos del circuito en internet y le pone la primera que se pueda descargar; pulsando otra vez, la siguiente. */
  const findPhoto = () => search('photo', async () => {
    const prev = found.current && found.current.next < found.current.list.length ? found.current : undefined
    const res = await putCircuitPhoto(live, prev?.next ?? 0, prev?.list)
    if (!res) return { ok: false, text: `No encontré fotos de «${live.name}» que se pudieran descargar. Puedes subir una tú.` }
    found.current = { list: res.list, next: res.index + 1 }
    setPending(undefined)
    const from = res.list[res.index].source === 'game' ? 'Imagen oficial del tramo, sacada de los archivos del juego.' : 'Foto de internet puesta.'
    return { ok: true, text: `${from} (${res.index + 1} de ${res.list.length}). Pulsa otra vez para probar con otra.` }
  }, 'No se pudieron buscar las fotos.')

  /** Rellena el país (con su bandera), la longitud y una descripción; nunca pisa lo que ya tienes. */
  const findData = () => search('data', async () => {
    const res = await fillCircuitData(live)
    if (res.fields.length) return { ok: true, text: `Rellenado: ${res.fields.join(', ')}.` }
    return { ok: false, text: res.reason === 'no-key' ? 'Para que la IA complete los datos hace falta tu clave de Groq (Ajustes → Avanzado).' : 'La IA no encontró datos nuevos de este circuito.' }
  }, 'No se pudieron generar los datos.')

  async function gamePhoto() {
    setPending(undefined)
    const ok = await putTrackPhoto(live.id, true).catch(() => false)
    setNote({ ok, text: ok ? 'Imagen puesta desde los archivos del juego.' : `El juego no trae imagen para «${live.name}». Puedes subir una tú.` })
  }

  function pick(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    input.value = '' // así se puede volver a elegir el mismo archivo
    if (!file) return
    setNote(undefined)
    setPending({ file, url: URL.createObjectURL(file) })
  }

  async function save() {
    if (!pending) return
    setSaving(true)
    try {
      await setCircuitImage(live.id, await resizePhoto(pending.file, 1600))
      setPending(undefined)
    } catch (err) {
      setNote({ ok: false, text: textOf(err, 'No se pudo guardar la imagen.') })
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      {pending
        ? <img class="thumb circuit-img" src={pending.url} alt={`Vista previa de ${live.name}`} />
        : live.imageId && <PhotoThumb photoId={live.imageId} alt={`Imagen de ${live.name}`} cls="circuit-img" />}
      {/* con foto, el mapa grabado sigue debajo */}
      {((!pending && !live.imageId) || live.trace) && <TrackMap trace={live.trace} name={live.name} />}
      <div class="actions map-actions">
        <button onClick={onFindMap}>Buscar mapa</button>
        <label class="file-btn">
          Subir foto
          <input type="file" accept="image/*" aria-label="Subir una foto del circuito" onChange={pick} disabled={saving} />
        </label>
        {canUseTrackPhoto(live) && <button onClick={gamePhoto} disabled={saving}>Foto del juego</button>}
        <button onClick={findPhoto} disabled={!!searching || saving}>{searching === 'photo' ? 'Buscando…' : found.current ? 'Otra foto con IA' : 'Fotos con IA'}</button>
        <button onClick={findData} disabled={!!searching}>{searching === 'data' ? 'Generando…' : 'Datos con IA'}</button>
        {pending && <button class="primary" onClick={save} disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button>}
      </div>
      <Notice msg={note} />
    </>
  )
}
