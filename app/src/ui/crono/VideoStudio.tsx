import { useEffect, useRef, useState } from 'preact/hooks'
import { momentAt } from '../../analysis/replay'
import { fmtLapTime } from '../../domain/lapTime'
import type { LapTrace } from '../../domain/types'
import { shareOrDownload } from '../../lib/download'
import { dec } from '../../lib/format'
import { record, videoName } from './camera'
import { drawHud, fitPath } from './draw'

/** Pone los datos de una vuelta encima de un vídeo tuyo (GoPro, DJI, otro móvil): marcas dónde empieza y se exporta. */
export function VideoStudio({ lap }: { lap: LapTrace }) {
  const [url, setUrl] = useState<string>()
  const [start, setStart] = useState(0)
  const [busy, setBusy] = useState(false)
  const [out, setOut] = useState<Blob>()
  const [error, setError] = useState('')
  const video = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const startRef = useRef(0)
  startRef.current = start
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url])

  useEffect(() => {
    if (!url) return
    const map = fitPath(lap.profile.x, lap.profile.z)
    let raf = 0
    const draw = () => {
      const v = video.current
      const c = canvas.current
      if (v && c && v.videoWidth) {
        const scale = Math.min(1, 1920 / v.videoWidth)
        if (c.width !== Math.round(v.videoWidth * scale)) {
          c.width = Math.round(v.videoWidth * scale)
          c.height = Math.round(v.videoHeight * scale)
        }
        const ctx = c.getContext('2d')!
        ctx.drawImage(v, 0, 0, c.width, c.height)
        const ms = Math.max(0, Math.min(lap.ms, (v.currentTime - startRef.current) * 1000))
        const now = momentAt(lap.profile, ms)
        const before = momentAt(lap.profile, Math.max(0, ms - 500))
        drawHud(ctx, c.width, c.height, { kmh: now.kmh, lapMs: ms, lapNo: lap.lap, gLat: 0, gLon: (now.kmh - before.kmh) / 3.6 / 0.5 / 9.81, path: map.path, dot: map.to(now.x, now.z) })
      }
      raf = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(raf)
  }, [url, lap])

  // mueve el comienzo y lleva el vídeo ahí, para ver si los datos ya cuadran con la imagen
  function nudge(d: number) {
    const next = Math.max(0, Math.round((start + d) * 10) / 10)
    setStart(next)
    const v = video.current
    if (v) {
      v.pause()
      v.currentTime = next
    }
  }

  async function exportVideo() {
    const v = video.current!
    setBusy(true)
    setError('')
    setOut(undefined)
    try {
      const until = Math.min(v.duration, start + lap.ms / 1000 + 1)
      v.currentTime = start
      await v.play()
      // el sonido del vídeo, si el navegador deja capturarlo
      const grab = (v as HTMLVideoElement & { captureStream?: () => MediaStream }).captureStream
      const stop = record(canvas.current!, grab ? grab.call(v).getAudioTracks() : [])
      await new Promise<void>((done) => {
        // si se cierra la pantalla a medias, el vídeo ya no está: se termina ahí en vez de esperar para siempre
        const check = () => (v.currentTime >= until || v.ended || !v.isConnected ? done() : void requestAnimationFrame(check))
        check()
      })
      v.pause()
      setOut(await stop())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo exportar el vídeo.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div class="crono-studio">
      <label class="file-btn">Elegir el vídeo de la vuelta {lap.lap} ({fmtLapTime(lap.ms)})
        <input
          type="file"
          accept="video/*"
          onChange={(e) => {
            const f = e.currentTarget.files?.[0]
            if (!f) return
            setUrl(URL.createObjectURL(f))
            setStart(0)
            setOut(undefined)
          }}
        />
      </label>
      {url && (
        <>
          <video ref={video} src={url} controls playsInline />
          <canvas ref={canvas} aria-label="Vista previa con los datos" />
          <p class="muted">Pausa el vídeo justo al cruzar la salida y márcalo; luego afina con los botones mirando los datos encima. Empieza en el segundo {dec(start)}.</p>
          <div class="actions" role="group" aria-label="Afinar el comienzo de la vuelta">
            {[-1, -0.1, 0.1, 1].map((d) => (
              <button type="button" disabled={busy} onClick={() => nudge(d)}>{`${d > 0 ? '+' : '−'}${dec(Math.abs(d), Math.abs(d) < 1 ? 1 : 0)} s`}</button>
            ))}
          </div>
          <div class="actions">
            <button type="button" disabled={busy} onClick={() => setStart(video.current?.currentTime ?? 0)}>La vuelta empieza aquí</button>
            <button type="button" class="primary" disabled={busy} onClick={() => void exportVideo()}>{busy ? 'Exportando… (dura lo que la vuelta)' : 'Exportar con datos'}</button>
            {out && <button type="button" class="primary" onClick={() => void shareOrDownload(videoName(out.type), out)}>Guardar vídeo</button>}
          </div>
        </>
      )}
      {error && <p class="errors" role="alert">{error}</p>}
    </div>
  )
}
