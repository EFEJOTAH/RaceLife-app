import { useRef, useState } from 'preact/hooks'
import { ensureWritable, forgetFolder, recallFolder, rememberFolder, type FolderHandle } from '../../mods/folders'
import { canInstall, canInstallFromBrowser, folderLooksRight, installFile, planInstall } from '../../mods/install'
import type { Game } from '../../mods/types'

type Msg = { ok: boolean; text: string }

const ACCEPT: Record<string, string> = { beamng: '.zip', ets2: '.scs,.zip', ace: '.kspkg', rbr: '.rpl,.lsp' }

const errName = (e: unknown) => (e as { name?: string } | null)?.name

/** Mensaje en español para un fallo del navegador al elegir carpeta o copiar. Null = el usuario canceló. */
function explain(e: unknown): Msg | null {
  switch (errName(e)) {
    case 'AbortError':
      return null
    case 'SecurityError':
      return { ok: false, text: 'El navegador no dejó abrir la carpeta. Pulsa «Instalar» otra vez; si se repite, copia el archivo a mano a la carpeta del juego.' }
    case 'NotFoundError':
      return { ok: false, text: 'La carpeta ya no existe. Pulsa «Instalar» para elegirla de nuevo.' }
    case 'NotAllowedError':
      return { ok: false, text: 'Sin permiso para escribir en la carpeta. Vuelve a pulsar «Instalar» y acepta el permiso.' }
    case 'QuotaExceededError':
      return { ok: false, text: 'No hay espacio suficiente en el disco para copiar el archivo.' }
    default:
      return { ok: false, text: 'No se pudo copiar el archivo. Comprueba que la carpeta existe y que el juego no la está usando.' }
  }
}

function hintFor(gameId: Game['id'], f: File): string {
  const plan = planInstall(gameId, { name: f.name, size: f.size })
  return plan.ok ? plan.folderHint : 'la carpeta del juego'
}

/** Instala un archivo que el usuario ya ha descargado en la carpeta del juego: elige archivo → elige carpeta (una vez) → copia. */
export function InstallBox({ game }: { game: Game }) {
  const [file, setFile] = useState<File>()
  const [msg, setMsg] = useState<Msg>()
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const working = useRef(false) // el estado llega tarde: esto frena un segundo clic inmediato

  // Si el juego no admite instalar desde aquí (Assetto Corsa, Rally), no hay nada que ofrecer: la guía ya lo explica.
  if (!canInstall(game.id)) return null

  if (!canInstallFromBrowser(window as unknown as { showDirectoryPicker?: unknown })) {
    return (
      <section class="panel" aria-label="Instalar desde un archivo">
        <h2>Instalar desde un archivo</h2>
        <p class="muted">La instalación automática solo funciona en Chrome o Edge en un PC. Sigue la guía «Cómo se instala».</p>
      </section>
    )
  }

  function choose(e: Event) {
    const f = (e.currentTarget as HTMLInputElement).files?.[0]
    setMsg(undefined)
    if (!f) return
    const plan = planInstall(game.id, { name: f.name, size: f.size })
    if (!plan.ok) {
      setFile(undefined)
      setMsg({ ok: false, text: plan.reason })
      return
    }
    setFile(f)
  }

  async function install() {
    if (!file) return
    const plan = planInstall(game.id, { name: file.name, size: file.size })
    if (!plan.ok || working.current) return
    working.current = true
    setBusy(true)
    setMsg(undefined)
    try {
      let handle = plan.remember ? await recallFolder(game.id) : undefined
      if (handle && !(await ensureWritable(handle))) {
        // Sin permiso para la carpeta recordada: no se abre el selector fuera de plazo; se pide pulsar otra vez.
        setMsg({ ok: false, text: 'Sin permiso para la carpeta. Pulsa «Instalar» otra vez y acepta el permiso, o usa «Cambiar carpeta».' })
        return
      }
      if (!handle) {
        const picker = (window as unknown as { showDirectoryPicker: (o: object) => Promise<FolderHandle> }).showDirectoryPicker
        handle = await picker.call(window, { id: game.id, mode: 'readwrite' })
        if (!folderLooksRight(plan, handle.name) && !confirm(`La carpeta elegida se llama «${handle.name}», y aquí debería ser ${plan.folderHint}. ¿Instalar ahí de todos modos?`)) {
          return
        }
        if (plan.remember) await rememberFolder(game.id, handle)
      }
      let result = await installFile(handle, file, { overwrite: false })
      if (result === 'exists') {
        if (!confirm(`Ya hay un archivo «${file.name}» en la carpeta «${handle.name}». ¿Sustituirlo?`)) return
        result = await installFile(handle, file, { overwrite: true })
      }
      setMsg({ ok: true, text: `Instalado en «${handle.name}». Abre el juego y actívalo allí.` })
      setFile(undefined)
      if (input.current) input.current.value = ''
    } catch (e) {
      if (errName(e) === 'NotFoundError') await forgetFolder(game.id).catch(() => {})
      setMsg(explain(e) ?? undefined)
    } finally {
      working.current = false
      setBusy(false)
    }
  }

  async function changeFolder() {
    try {
      const had = await recallFolder(game.id)
      await forgetFolder(game.id)
      setMsg({ ok: true, text: had ? 'Carpeta olvidada. La próxima vez te la pedirá de nuevo.' : 'No había ninguna carpeta guardada.' })
    } catch {
      setMsg({ ok: false, text: 'No se pudo olvidar la carpeta.' })
    }
  }

  return (
    <section class="panel" aria-label="Instalar desde un archivo">
      <h2>Instalar desde un archivo</h2>
      <p class="muted">
        Descarga el mod desde un sitio de la lista y elígelo aquí: RaceLife lo copia a la carpeta del juego. Solo copia el archivo que elijas.
      </p>
      {file && <p class="muted">Se copiará a {hintFor(game.id, file)}.</p>}
      {msg && <p class={msg.ok ? 'notice ok' : 'notice bad'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
      <input ref={input} type="file" hidden accept={ACCEPT[game.id]} onChange={choose} />
      <div class="actions">
        <button onClick={() => input.current?.click()} disabled={busy}>Elegir archivo…</button>
        {file && <button class="primary" onClick={install} disabled={busy}>{busy ? 'Instalando…' : `Instalar «${file.name}»`}</button>}
        <button onClick={changeFolder} disabled={busy}>Cambiar carpeta</button>
      </div>
    </section>
  )
}
