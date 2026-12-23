import { useState } from 'preact/hooks'
import { resetAll } from '../../db/repo'
import { MAPBOX_KEY } from '../../lib/mapbox'
import { clearLocal } from '../../lib/store'
import { clearLapVideos } from '../../telemetry/onboard'
import { Notice, type Msg } from '../shared/Notice'

/** Borra todo lo guardado en este dispositivo, con una palabra escrita como seguro. */
export function Reset() {
  const [asking, setAsking] = useState(false)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<Msg>()
  const sure = typed.trim().toUpperCase() === 'BORRAR'

  async function wipe(e: Event) {
    e.preventDefault()
    if (!sure) return
    setBusy(true)
    try {
      await resetAll()
      clearLocal([MAPBOX_KEY])
      await clearLapVideos()
      location.hash = '#/inicio'
      location.reload()
    } catch {
      setBusy(false)
      setMsg({ ok: false, text: 'No se pudo borrar todo. Cierra y abre RaceLife y vuelve a intentarlo.' })
    }
  }

  return (
    <section class="panel reset-panel" aria-label="Empezar de cero">
      <h2>Empezar de cero</h2>
      <p class="muted">
        Borra todos los datos de esta app en este dispositivo: coches, actividades, circuitos, mapas, vueltas, vídeos, fotos, ajustes y perfil. Se conservan solo tus claves de Groq y Mapbox.
        No se puede deshacer: si quieres guardarlos antes, haz una copia en «Copias y sincronización».
      </p>
      {!asking ? (
        <div class="actions"><button class="danger" onClick={() => setAsking(true)}>Borrar todos los datos…</button></div>
      ) : (
        <form class="form" onSubmit={(e) => void wipe(e)}>
          <label>Escribe BORRAR para confirmar
            <input value={typed} autocomplete="off" onInput={(e) => setTyped(e.currentTarget.value)} />
          </label>
          <Notice msg={msg} />
          <div class="actions">
            <button class="danger" type="submit" disabled={!sure || busy}>{busy ? 'Borrando…' : 'Borrar todo y empezar de cero'}</button>
            <button type="button" disabled={busy} onClick={() => { setAsking(false); setTyped('') }}>Cancelar</button>
          </div>
        </form>
      )}
    </section>
  )
}
