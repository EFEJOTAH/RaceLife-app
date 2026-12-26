import { useEffect, useRef, useState } from 'preact/hooks'
import { gone } from '../../lib/morph'
import { GUIDES, syncGame, type SyncGame, type SyncResult } from '../../telemetry/sync'

/** Sincroniza y, si no sale solo, abre la guía de ese simulador. */
export function useSync() {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<SyncResult>()
  const [guide, setGuide] = useState<SyncGame>()
  const run = async (game: SyncGame) => {
    setBusy(true)
    setResult(undefined)
    const r = await syncGame(game)
    setResult(r)
    setGuide(r.ok ? undefined : game)
    setBusy(false)
  }
  const dialog = guide && <SyncGuide game={guide} busy={busy} problem={result?.text} retry={() => void run(guide)} close={() => setGuide(undefined)} />
  return { busy, result, run, dialog }
}

function SyncGuide({ game, busy, problem, retry, close }: { game: SyncGame; busy: boolean; problem?: string; retry: () => void; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  const g = GUIDES[game.name]
  return (
    <dialog ref={ref} class="sync-guide" aria-labelledby="sync-guide-title" onClose={(e) => void gone(e.currentTarget, close)}>
      <h2 id="sync-guide-title">Cómo conectar {game.name}</h2>
      <p class="sync-guide-problem" role="status">{busy ? 'Probando…' : problem}</p>
      <ol>{g.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      {g.link && <p><a href={g.link.url} target="_blank" rel="noreferrer">{g.link.label}</a></p>}
      <div class="sync-guide-actions">
        <button type="button" onClick={() => ref.current?.close()}>Cerrar</button>
        <button type="button" class="go" disabled={busy} onClick={retry}>Probar otra vez</button>
      </div>
    </dialog>
  )
}
