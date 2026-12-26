import { useEffect, useState } from 'preact/hooks'
import { qr } from '../../lib/qr'
import { readText, writeText } from '../../lib/store'
import { CODE_KEY, syncWithPc } from '../../sync/lan'
import { Notice, type Msg } from '../shared/Notice'

/** Un código QR en su papel blanco. */
function Qr({ text }: { text: string }) {
  const cells = qr(text)
  if (!cells) return null
  const n = cells.length
  return (
    <svg class="qr" viewBox={`-3 -3 ${n + 6} ${n + 6}`} role="img" aria-label={`Código QR de ${text}`} shape-rendering="crispEdges">
      <path d={cells.map((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : '')).join('')).join('')} />
    </svg>
  )
}

/** Sincronización con el iPhone por la red local: en Windows enseña la dirección y el código; en el iPhone, el botón de sincronizar. */
export function SyncPanel() {
  const [host, setHost] = useState<{ url?: string; setupUrl?: string; secure: boolean; code: string }>()
  const [code, setCode] = useState(() => readText(CODE_KEY) ?? '')
  const [msg, setMsg] = useState<Msg>()
  const [busy, setBusy] = useState(false)
  // la primera vez el certificado tarda unos segundos en crearse: se vuelve a preguntar hasta que esté
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    // en el iPhone: la app ya está guardada entera y abre sin conexión
    if (!window.petrolLan) return void navigator.serviceWorker?.ready.then(() => setSaved(true))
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
          <div class="phone-setup">
            {host.setupUrl && <Qr text={host.setupUrl} />}
            <div>
              <p><b>Instálala en tu iPhone.</b> Con el iPhone en esta misma wifi, apunta al código con la cámara y sigue los pasos. Solo se hace una vez.</p>
              <p class="muted">También puedes escribir en Safari <strong>{host.setupUrl}</strong></p>
              <p><b>Pasa tus datos.</b> En el iPhone entra en Ajustes, Copias y sincronización, y escribe este código:</p>
              <p class="pair-code">{host.code.slice(0, 3)} {host.code.slice(3)}</p>
              <p class="muted">Ese código también abre la sesión en directo en el iPhone, para llevarlo junto al volante. Después funciona sin el PC y sin conexión. Al volver a casa, sincroniza otra vez y los dos quedan igual.</p>
            </div>
          </div>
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
    writeText(CODE_KEY, code.trim())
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
      {'serviceWorker' in navigator && <p class={saved ? 'saved-ok' : 'muted'}>{saved ? 'RaceLife está guardada en este iPhone y abre sin conexión.' : 'Guardando RaceLife en este iPhone para usarla sin conexión: no la cierres todavía.'}</p>}
      <Notice msg={msg} />
      <div class="form">
        <label>Código del PC (Ajustes → Copias y sincronización)
          <input inputMode="numeric" enterkeyhint="done" autocomplete="off" maxLength={7} placeholder="123 456" value={code} onInput={(e) => setCode(e.currentTarget.value.replace(/\D/g, '').slice(0, 6))} />
        </label>
      </div>
      <div class="actions"><button class="primary" onClick={go} disabled={busy || code.trim().length < 6}>{busy ? 'Sincronizando…' : 'Sincronizar con el PC'}</button></div>
    </section>
  )
}
