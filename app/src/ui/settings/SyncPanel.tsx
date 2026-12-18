import { useEffect, useState } from 'preact/hooks'
import { syncWithPc } from '../../sync/lan'

const KEY = 'petrolapp-sync-code'
const read = () => { try { return localStorage.getItem(KEY) ?? '' } catch { return '' } }

/** Sincronización con el iPhone por la red local: en Windows enseña la dirección y el código; en el iPhone, el botón de sincronizar. */
export function SyncPanel() {
  const [host, setHost] = useState<{ url?: string; setupUrl?: string; secure: boolean; code: string }>()
  const [code, setCode] = useState(read())
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>()
  const [busy, setBusy] = useState(false)
  // la primera vez el certificado tarda unos segundos en crearse: se vuelve a preguntar hasta que esté
  useEffect(() => {
    if (!window.petrolLan) return
    const ask = () => void window.petrolLan?.info().then(setHost).catch(() => undefined)
    ask()
    const t = setInterval(ask, 3000)
    return () => clearInterval(t)
  }, [])

  if (window.petrolLan) {
    return (
      <section class="panel" aria-label="Sincronizar con el iPhone">
        <h2>iPhone</h2>
        {!host?.url ? (
          <p class="muted">{host ? 'No hay conexión de red local: conecta el PC a la wifi.' : 'Preparando…'}</p>
        ) : host.secure ? (
          <>
            <p><b>Una sola vez:</b> en el iPhone (misma wifi) abre Safari en <strong>{host.setupUrl}</strong> y sigue los 4 pasos: instalas un certificado propio de RaceLife y añades la app a la pantalla de inicio.</p>
            <p>Dirección de la app: <strong>{host.url}</strong></p>
            <p>Código para emparejar: <strong>{host.code}</strong></p>
            <p class="muted">Queda como una app aparte: abre sin el PC, con GPS y sin conexión. Cuando estés en casa, «Sincronizar con el PC» en sus Ajustes pasa los datos en los dos sentidos.</p>
          </>
        ) : (
          <>
            <p>No se pudo crear el certificado: el iPhone solo podrá usar la app con el PC encendido, en <strong>{host.url}</strong>, sin GPS.</p>
            <p>Código para emparejar: <strong>{host.code}</strong></p>
          </>
        )}
        <p class="muted">Si Windows pregunta por el cortafuegos, permite el acceso en redes privadas.</p>
      </section>
    )
  }
  if (!/^https?:$/.test(location.protocol)) return null

  async function go() {
    setBusy(true)
    setMsg(undefined)
    try {
      localStorage.setItem(KEY, code.trim())
    } catch { /* sin almacenamiento: se escribe cada vez */ }
    try {
      const r = await syncWithPc(code)
      setMsg({ ok: true, text: `Sincronizado. Del PC llegaron o se actualizaron ${r.vehicles} coches, ${r.activities} actividades y ${r.circuits} circuitos.` })
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'No se pudo sincronizar.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section class="panel" aria-label="Sincronizar con el PC">
      <h2>Sincronizar con el PC</h2>
      <p class="muted">Con la app de Windows abierta y el iPhone en la misma wifi: lo del iPhone pasa al PC y lo del PC al iPhone, sin borrar nada.</p>
      {msg && <p class={msg.ok ? 'notice ok' : 'notice bad'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
      <div class="form">
        <label>Código del PC (Ajustes → iPhone)
          <input inputMode="numeric" autocomplete="off" maxLength={6} value={code} onInput={(e) => setCode((e.currentTarget as HTMLInputElement).value)} />
        </label>
      </div>
      <div class="actions"><button class="primary" onClick={go} disabled={busy || code.trim().length < 6}>{busy ? 'Sincronizando…' : 'Sincronizar con el PC'}</button></div>
    </section>
  )
}
