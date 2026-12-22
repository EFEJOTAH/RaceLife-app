import { useEffect, useState } from 'preact/hooks'

declare global {
  interface Window {
    /** Solo en la app de escritorio: saca los camiones 3D de la copia de ETS2 de este PC. */
    petrolArt?: {
      status: () => Promise<{ game: boolean }>
      generate: () => Promise<{ error?: string }>
      onProgress: (cb: (p: { what: string; pct: number }) => void) => () => void
    }
  }
}

/** Botón para generar los camiones 3D. No sale fuera del escritorio ni sin el juego instalado. */
export function TruckArtSetup() {
  const api = window.petrolArt
  const [game, setGame] = useState(false)
  const [progress, setProgress] = useState<{ what: string; pct: number }>()
  const [error, setError] = useState('')
  useEffect(() => { void api?.status().then((s) => setGame(s.game)) }, [])
  useEffect(() => api?.onProgress(setProgress), [])
  if (!api || !game) return null
  const make = async () => {
    setError('')
    setProgress({ what: 'Preparando', pct: 0 })
    const done = await api.generate()
    if (done.error) { setError(done.error); setProgress(undefined) } else location.reload()
  }
  return (
    <div class="td-art">
      {progress ? (
        <>
          <p>{progress.what}…</p>
          <progress max={100} value={progress.pct} aria-label="Generando los camiones">{progress.pct} %</progress>
        </>
      ) : (
        <>
          <button type="button" class="td-cta" onClick={make}>Crear camiones 3D desde tu ETS2</button>
          <p>Se hacen en este PC con los archivos de tu juego. Tarda unos minutos y ocupa cerca de 600 MB.</p>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
