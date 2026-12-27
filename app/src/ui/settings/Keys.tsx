// Las claves opcionales del usuario: satélite de Mapbox y ayuda de IA de Groq.
import { useState } from 'preact/hooks'
import { GroqError, testKey } from '../../ai/groq'
import { cleanKey, clearGroqKey, getGroqKey, setGroqKey } from '../../ai/key'
import { getMapboxKey, setMapboxKey } from '../../lib/mapbox'
import { useLive } from '../session/useLive'
import { Notice, type Msg } from '../shared/Notice'

function KeyField({ label, value, onInput }: { label: string; value: string; onInput: (v: string) => void }) {
  return (
    <div class="form">
      <label>{label}
        <input type="password" autocomplete="off" autocapitalize="off" spellcheck={false} value={value} onInput={(e) => onInput(e.currentTarget.value)} />
      </label>
    </div>
  )
}

export function MapboxKey() {
  const [draft, setDraft] = useState(getMapboxKey)
  const [msg, setMsg] = useState<Msg>()
  const store = (key: string) => {
    setMapboxKey(key)
    setDraft(key)
    setMsg({ ok: true, text: 'Guardado. Abre de nuevo el mapa satélite para que lo use.' })
  }
  return (
    <section class="panel" aria-label="Satélite Mapbox">
      <h2>Satélite de más calidad (Mapbox)</h2>
      <p class="muted">
        Opcional. Con tu clave gratuita de Mapbox el mapa satélite de Telemetría sale de Mapbox en vez de Esri.{' '}
        <a href="https://account.mapbox.com/access-tokens/" target="_blank" rel="noopener">Consigue una clave pública (pk.…)</a>. Se guarda solo en este dispositivo.
        Sin clave se usa Esri. Cada foto del mapa se pide a Mapbox con tu clave, y el plan gratuito tiene un límite mensual.
      </p>
      <KeyField label="Clave de Mapbox" value={draft} onInput={(v) => { setDraft(v); setMsg(undefined) }} />
      <Notice msg={msg} />
      <div class="actions">
        <button class="primary" onClick={() => store(cleanKey(draft))}>Guardar</button>
        {draft && <button class="danger" onClick={() => store('')}>Quitar clave</button>}
      </div>
    </section>
  )
}

export function GroqKey() {
  const saved = useLive(async () => ({ ai: await getGroqKey() }))
  const [draft, setDraft] = useState('')
  const [msg, setMsg] = useState<Msg>()
  const [busy, setBusy] = useState(false)

  async function save() {
    const key = cleanKey(draft)
    if (!key) return setMsg({ ok: false, text: 'Pega primero tu clave de Groq.' })
    setBusy(true)
    setMsg(undefined)
    try {
      const { model } = await testKey(key)
      await setGroqKey(key, model)
      setDraft('')
      setMsg({ ok: true, text: 'Clave válida. La ayuda de IA está activada.' })
    } catch (err) {
      setMsg({ ok: false, text: err instanceof GroqError ? err.message : 'No se pudo guardar la clave.' })
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    await clearGroqKey()
    setMsg({ ok: true, text: 'Clave quitada. La ayuda de IA está desactivada.' })
  }

  return (
    <section class="panel" aria-label="Ayuda de IA">
      <h2>Ayuda de IA (Groq)</h2>
      <p class="muted">
        Opcional: el ingeniero y la explicación de tus vueltas funcionan sin ella. Encuentra el mapa de circuitos cuyo nombre no coincide
        con el de OpenStreetMap y contesta por radio a preguntas abiertas («¿cómo remonto?»). Necesitas tu propia clave gratuita de Groq: <a href="https://console.groq.com/keys" target="_blank" rel="noopener">consíguela aquí</a>.
      </p>
      <p class="muted">
        La clave se guarda solo en este dispositivo y no entra en las copias de seguridad. Para buscar un mapa se envía a Groq
        el nombre del circuito, el simulador, el tipo y, si pides un trazado aproximado, la posición del lugar elegido. Al preguntar por radio
        se envía tu pregunta con los datos de la carrera y de tus vueltas, sin nombres de pilotos.
      </p>
      {saved?.ai && <p class="muted">Clave guardada: …{saved.ai.key.slice(-4)}</p>}
      <KeyField label="Clave de Groq" value={draft} onInput={setDraft} />
      <Notice msg={msg} />
      <div class="actions">
        <button class="primary" onClick={save} disabled={busy}>{busy ? 'Probando…' : 'Guardar y probar'}</button>
        {saved?.ai && <button class="danger" onClick={remove} disabled={busy}>Quitar clave</button>}
      </div>
    </section>
  )
}
