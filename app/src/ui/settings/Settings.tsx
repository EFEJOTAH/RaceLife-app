import { useEffect, useState } from 'preact/hooks'
import { BackupError, exportBackup, importBackup, recordBackupDone, type ImportMode } from '../../backup/backup'
import { cleanKey, clearGroqKey, getGroqKey, setGroqKey } from '../../ai/key'
import { GroqError, testKey } from '../../ai/groq'
import { getMapboxKey, setMapboxKey } from '../../lib/mapbox'
import { getMeta, resetAll } from '../../db/repo'
import { SyncPanel } from './SyncPanel'
import { ColorPicker } from './ColorPicker'
import { NamePanel } from '../home/ProfileCard'
import { TelemetryPanel } from '../session/TelemetryPanel'
import { useLive } from '../session/useLive'

type Msg = { ok: boolean; text: string }
type Tab = 'yo' | 'juego' | 'datos' | 'avanzado'
const TABS: [Tab, string][] = [['yo', 'Tú'], ['juego', 'Juego y telemetría'], ['datos', 'Copias y sincronización'], ['avanzado', 'Avanzado']]

export function Settings() {
  const meta = useLive(async () => ({ at: await getMeta<number>('lastBackupAt') }))
  const [tab, setTab] = useState<Tab>(() => TABS.find(([id]) => id === location.hash.split('/')[2])?.[0] ?? 'yo')
  const [persisted, setPersisted] = useState<boolean>()
  const [mode, setMode] = useState<ImportMode>('merge')
  const [msg, setMsg] = useState<Msg>()
  const [ready, setReady] = useState<File>()
  const [busy, setBusy] = useState(false)
  const [resetAsk, setResetAsk] = useState(false)
  const [resetText, setResetText] = useState('')
  const [keyDraft, setKeyDraft] = useState('')
  const [aiMsg, setAiMsg] = useState<Msg>()
  const [aiBusy, setAiBusy] = useState(false)
  const [mapboxDraft, setMapboxDraft] = useState(getMapboxKey)
  const [mapboxSaved, setMapboxSaved] = useState(false)
  const saved = useLive(async () => ({ ai: await getGroqKey() }))

  async function saveKey() {
    const key = cleanKey(keyDraft)
    if (!key) {
      setAiMsg({ ok: false, text: 'Pega primero tu clave de Groq.' })
      return
    }
    setAiBusy(true)
    setAiMsg(undefined)
    try {
      const { model } = await testKey(key)
      await setGroqKey(key, model)
      setKeyDraft('')
      setAiMsg({ ok: true, text: 'Clave válida. La ayuda de IA está activada.' })
    } catch (err) {
      setAiMsg({ ok: false, text: err instanceof GroqError ? err.message : 'No se pudo guardar la clave.' })
    } finally {
      setAiBusy(false)
    }
  }

  async function removeKey() {
    await clearGroqKey()
    setAiMsg({ ok: true, text: 'Clave quitada. La ayuda de IA está desactivada.' })
  }

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => {})
  }, [])

  // Dos pasos: Safari solo deja descargar con un toque reciente, y preparar una copia con fotos tarda.
  async function prepare() {
    setBusy(true)
    setMsg(undefined)
    setReady(undefined)
    try {
      const blob = await exportBackup()
      const name = `racelife-${new Date().toLocaleDateString('sv-SE')}.zip`
      setReady(new File([blob], name, { type: 'application/zip' }))
      setMsg({ ok: true, text: 'Copia lista. Pulsa «Descargar» para guardarla.' })
    } catch {
      setMsg({ ok: false, text: 'No se pudo preparar la copia.' })
    } finally {
      setBusy(false)
    }
  }

  function download() {
    if (!ready) return
    const url = URL.createObjectURL(ready)
    const a = document.createElement('a')
    a.href = url
    a.download = ready.name
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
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
      if ((err as DOMException).name !== 'AbortError') {
        setMsg({ ok: false, text: 'No se pudo compartir la copia. Prueba con «Descargar».' })
      }
    }
  }

  const canShare = !!ready && typeof navigator.canShare === 'function' && navigator.canShare({ files: [ready] })

  async function doImport(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    if (!file) return
    if (
      mode === 'replace' &&
      !confirm('«Sustituir todo» borra todos los vehículos, actividades, circuitos y tu perfil que tienes ahora y los cambia por los de la copia. ¿Continuar?')
    ) {
      input.value = ''
      return
    }
    setBusy(true)
    setMsg(undefined)
    try {
      const r = await importBackup(file, mode)
      setMsg({
        ok: true,
        text: `Importación terminada: ${r.vehicles} vehículos, ${r.activities} actividades, ${r.circuits} circuitos y ${r.photos} fotos nuevos o actualizados.`,
      })
    } catch (err) {
      setMsg({ ok: false, text: err instanceof BackupError ? err.message : 'No se pudo importar la copia.' })
    } finally {
      setBusy(false)
      input.value = ''
    }
  }

  return (
    <section class="settings">
      <h1>Ajustes</h1>
      <p class="muted settings-intro">Elige qué quieres cambiar. Todo se guarda solo en este dispositivo.</p>
      <nav class="lb-tabs settings-tabs" role="tablist" aria-label="Apartados de ajustes">
        {TABS.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={id === tab} class={id === tab ? 'on' : ''} onClick={() => setTab(id)}>{label}</button>
        ))}
      </nav>
      {msg && (
        <p class={msg.ok ? 'notice ok' : 'notice bad'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>
      )}

      {tab === 'yo' && (
        <>
        <NamePanel />
        <ColorPicker />

        </>
      )}
      {tab === 'juego' && (
        <>
        <TelemetryPanel />

        <section class="panel" aria-label="Satélite Mapbox">
          <h2>Satélite de más calidad (Mapbox)</h2>
          <p class="muted">
            Opcional. Con tu clave gratuita de Mapbox el mapa satélite de Telemetría sale de Mapbox en vez de Esri.{' '}
            <a href="https://account.mapbox.com/access-tokens/" target="_blank" rel="noopener">Consigue una clave pública (pk.…)</a>. Se guarda solo en este dispositivo.
            Sin clave se usa Esri. Cada foto del mapa se pide a Mapbox con tu clave, y el plan gratuito tiene un límite mensual.
          </p>
          <div class="form">
            <label>Clave de Mapbox
              <input type="password" autocomplete="off" spellcheck={false} aria-label="Clave de Mapbox" value={mapboxDraft} onInput={(e) => { setMapboxDraft((e.currentTarget as HTMLInputElement).value); setMapboxSaved(false) }} />
            </label>
          </div>
          <div class="actions">
            <button class="primary" onClick={() => { setMapboxKey(cleanKey(mapboxDraft)); setMapboxSaved(true) }}>Guardar</button>
            {mapboxDraft && <button class="danger" onClick={() => { setMapboxKey(''); setMapboxDraft(''); setMapboxSaved(true) }}>Quitar clave</button>}
          </div>
          {mapboxSaved && <p class="notice ok" role="status">Guardado. Abre de nuevo el mapa satélite para que lo use.</p>}
        </section>

        </>
      )}
      {tab === 'datos' && (
        <>
        <SyncPanel />

        <section class="panel" aria-label="Copia de seguridad">
          <h2>Copia de seguridad</h2>
          <p class="muted">
            Última copia: {meta?.at ? new Date(meta.at).toLocaleString('es-ES') : 'todavía no has hecho ninguna'}
          </p>
          <p class="muted">Tus datos solo están en este dispositivo. La copia es la forma de pasarlos entre el PC y el iPhone.</p>
          <div class="actions">
            <button class={ready ? '' : 'primary'} onClick={prepare} disabled={busy}>
              {ready ? 'Preparar de nuevo' : 'Preparar copia'}
            </button>
            {ready && <button class="primary" onClick={download}>Descargar</button>}
            {canShare && <button onClick={share}>Guardar en Archivos / Compartir</button>}
          </div>
        </section>

        <section class="panel" aria-label="Importar copia">
          <h2>Importar copia</h2>
          <fieldset class="choice">
            <legend>Al importar</legend>
            <label>
              <input type="radio" name="mode" checked={mode === 'merge'} onChange={() => setMode('merge')} />
              Combinar con lo que ya tengo
            </label>
            <label>
              <input type="radio" name="mode" checked={mode === 'replace'} onChange={() => setMode('replace')} />
              Sustituir todo
            </label>
          </fieldset>
          <input type="file" accept=".zip,application/zip" aria-label="Elegir copia de seguridad" onChange={doImport} disabled={busy} />
        </section>

        <section class="panel" aria-label="Almacenamiento">
          <h2>Almacenamiento</h2>
          <p class="muted">
            {persisted === undefined
              ? 'Almacenamiento persistente: no disponible en este navegador.'
              : persisted
                ? 'Almacenamiento persistente: activado.'
                : 'Almacenamiento persistente: no activado. El navegador podría borrar los datos si necesita espacio. Instala la app y haz copias con frecuencia.'}
          </p>
        </section>

        </>
      )}
      {tab === 'avanzado' && (
        <>
        <section class="panel" aria-label="Datos de mapas">
          <h2>Datos de mapas</h2>
          <p class="muted">
            Los trazados de los circuitos proceden de OpenStreetMap, © colaboradores de OpenStreetMap, bajo licencia ODbL.{' '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">Más información</a>
          </p>
          <p class="muted">Al buscar un mapa solo se envía a OpenStreetMap el texto que escribes en la búsqueda. Si activas la ayuda de IA, a Groq se le envía además el nombre del circuito, el simulador y el tipo (y la posición del lugar si pides un trazado aproximado).</p>
        </section>

        <section class="panel" aria-label="Ayuda de IA">
          <h2>Ayuda de IA (Groq)</h2>
          <p class="muted">
            Opcional. Ayuda a encontrar el mapa de circuitos de simulador cuyo nombre no coincide con el de OpenStreetMap. Necesitas
            tu propia clave gratuita de Groq:{' '}
            <a href="https://console.groq.com/keys" target="_blank" rel="noopener">consíguela aquí</a>.
          </p>
          <p class="muted">
            La clave se guarda solo en este dispositivo y no entra en las copias de seguridad. Al usar la ayuda se envía a Groq únicamente
            el nombre del circuito, el simulador, el tipo y, si pides un trazado aproximado, la posición del lugar elegido.
          </p>
          {aiMsg && <p class={aiMsg.ok ? 'notice ok' : 'notice bad'} role={aiMsg.ok ? 'status' : 'alert'}>{aiMsg.text}</p>}
          {saved?.ai && <p class="muted">Clave guardada: …{saved.ai.key.slice(-4)}</p>}
          <div class="form">
            <label>Clave de Groq
              <input
                type="password"
                autocomplete="off"
                autocapitalize="off"
                spellcheck={false}
                aria-label="Clave de Groq"
                value={keyDraft}
                onInput={(e) => setKeyDraft((e.currentTarget as HTMLInputElement).value)}
              />
            </label>
          </div>
          <div class="actions">
            <button class="primary" onClick={saveKey} disabled={aiBusy}>{aiBusy ? 'Probando…' : 'Guardar y probar'}</button>
            {saved?.ai && <button class="danger" onClick={removeKey} disabled={aiBusy}>Quitar clave</button>}
          </div>
        </section>

        <section class="panel reset-panel" aria-label="Empezar de cero">
          <h2>Empezar de cero</h2>
          <p class="muted">
            Borra todos los datos de esta app en este dispositivo: coches, actividades, circuitos, mapas, vueltas, fotos y perfil. Se conserva solo tu clave de Groq.
            No se puede deshacer: si quieres guardarlos antes, haz una copia de seguridad arriba.
          </p>
          {!resetAsk ? (
            <div class="actions"><button class="danger" onClick={() => setResetAsk(true)}>Resetear todos los datos…</button></div>
          ) : (
            <form
              class="form"
              onSubmit={async (e) => {
                e.preventDefault()
                if (resetText.trim().toUpperCase() !== 'BORRAR') return
                await resetAll()
                try {
                  Object.keys(localStorage).filter((k) => k.startsWith('petrolapp')).forEach((k) => localStorage.removeItem(k))
                } catch {
                  /* sin almacenamiento local: no hay nada más que borrar */
                }
                location.hash = '#/inicio'
                location.reload()
              }}
            >
              <label>Escribe BORRAR para confirmar
                <input value={resetText} autocomplete="off" aria-label="Escribe BORRAR para confirmar" onInput={(e) => setResetText((e.currentTarget as HTMLInputElement).value)} />
              </label>
              <div class="actions">
                <button class="danger" type="submit" disabled={resetText.trim().toUpperCase() !== 'BORRAR'}>Borrar todo y empezar de cero</button>
                <button type="button" onClick={() => { setResetAsk(false); setResetText('') }}>Cancelar</button>
              </div>
            </form>
          )}
        </section>

        <section class="panel" aria-label="Aviso legal">
          <h2>Aviso legal</h2>
          <p class="muted">RaceLife es el proyecto de un fan, de código abierto y sin ánimo de lucro: no se vende ni se gana dinero con él. Las imágenes de coches y circuitos, los logotipos y los nombres de marcas y juegos no son mías: pertenecen a sus dueños (fabricantes, estudios y autores de las fotos) y se usan solo para identificar cada coche y circuito. No tiene relación con ninguno de ellos ni su aprobación.</p>
        </section>
        </>
      )}
    </section>
  )
}
