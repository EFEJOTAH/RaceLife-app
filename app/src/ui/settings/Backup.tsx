import { useEffect, useState } from 'preact/hooks'
import { BackupError, exportBackup, importBackup, recordBackupDone, type ImportMode } from '../../backup/backup'
import { getMeta } from '../../db/repo'
import { download } from '../../lib/download'
import { isoDay } from '../../lib/format'
import { useLive } from '../session/useLive'
import { Notice, type Msg } from '../shared/Notice'

const MODES: [ImportMode, string][] = [['merge', 'Combinar con lo que ya tengo'], ['replace', 'Sustituir todo']]
const REPLACE_WARNING = '«Sustituir todo» borra todos los vehículos, actividades, circuitos y tu perfil que tienes ahora y los cambia por los de la copia. ¿Continuar?'

/** Copia de seguridad: guardarla en un archivo y recuperarla. */
export function Backup() {
  const meta = useLive(async () => ({ at: await getMeta<number>('lastBackupAt') }))
  const [mode, setMode] = useState<ImportMode>('merge')
  const [ready, setReady] = useState<File>()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<Msg>()
  const [importMsg, setImportMsg] = useState<Msg>()

  // Dos pasos: Safari solo deja descargar con un toque reciente, y preparar una copia con fotos tarda.
  async function prepare() {
    setBusy(true)
    setMsg(undefined)
    setReady(undefined)
    try {
      const blob = await exportBackup()
      setReady(new File([blob], `racelife-${isoDay()}.zip`, { type: 'application/zip' }))
      setMsg({ ok: true, text: 'Copia lista. Pulsa «Descargar» para guardarla.' })
    } catch {
      setMsg({ ok: false, text: 'No se pudo preparar la copia.' })
    } finally {
      setBusy(false)
    }
  }

  function save() {
    if (!ready) return
    download(ready.name, ready)
    void recordBackupDone()
    setMsg({ ok: true, text: 'Descarga iniciada. Comprueba que el archivo está en tus descargas; si no, vuelve a pulsar «Descargar».' })
  }

  async function share() {
    if (!ready) return
    try {
      await navigator.share({ files: [ready] })
      await recordBackupDone()
      setMsg({ ok: true, text: 'Copia guardada o compartida.' })
    } catch (err) {
      if ((err as DOMException).name !== 'AbortError') setMsg({ ok: false, text: 'No se pudo compartir la copia. Prueba con «Descargar».' })
    }
  }

  async function restore(input: HTMLInputElement) {
    const file = input.files?.[0]
    if (!file) return
    if (mode === 'replace' && !confirm(REPLACE_WARNING)) {
      input.value = ''
      return
    }
    setBusy(true)
    setImportMsg(undefined)
    try {
      const r = await importBackup(file, mode)
      setImportMsg({ ok: true, text: `Importación terminada: ${r.vehicles} vehículos, ${r.activities} actividades, ${r.circuits} circuitos y ${r.photos} fotos nuevos o actualizados.` })
    } catch (err) {
      setImportMsg({ ok: false, text: err instanceof BackupError ? err.message : 'No se pudo importar la copia.' })
    } finally {
      setBusy(false)
      input.value = ''
    }
  }

  const canShare = !!ready && !!navigator.canShare?.({ files: [ready] })
  return (
    <>
      <section class="panel" aria-label="Copia de seguridad">
        <h2>Copia de seguridad</h2>
        <p class="muted">Última copia: {meta?.at ? new Date(meta.at).toLocaleString('es-ES') : 'todavía no has hecho ninguna'}</p>
        <p class="muted">Tus datos solo están en este dispositivo. La copia es la forma de pasarlos entre el PC y el iPhone.</p>
        <Storage />
        <Notice msg={msg} />
        <div class="actions">
          <button class={ready ? '' : 'primary'} onClick={prepare} disabled={busy}>{ready ? 'Preparar de nuevo' : 'Preparar copia'}</button>
          {ready && <button class="primary" onClick={save}>Descargar</button>}
          {canShare && <button onClick={share}>Guardar en Archivos / Compartir</button>}
        </div>
      </section>

      <section class="panel" aria-label="Importar copia">
        <h2>Importar copia</h2>
        <fieldset class="choice">
          <legend>Al importar</legend>
          {MODES.map(([id, label]) => (
            <label key={id}>
              <input type="radio" name="mode" checked={mode === id} onChange={() => setMode(id)} />
              {label}
            </label>
          ))}
        </fieldset>
        <Notice msg={importMsg} />
        <div class="actions">
          <label class="file-btn">{busy ? 'Un momento…' : 'Elegir copia (.zip)'}
            <input type="file" accept=".zip,application/zip" disabled={busy} onChange={(e) => void restore(e.currentTarget)} />
          </label>
        </div>
      </section>
    </>
  )
}

/** Avisa si el navegador no promete conservar los datos cuando falte espacio. */
function Storage() {
  const [persisted, setPersisted] = useState<boolean>()
  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => {})
  }, [])
  return persisted === false ? <p class="notice">El navegador podría borrar tus datos si le falta espacio. Instala la app y haz copias con frecuencia.</p> : null
}
