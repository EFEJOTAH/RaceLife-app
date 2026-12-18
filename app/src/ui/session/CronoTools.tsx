import { useEffect, useRef, useState } from 'preact/hooks'
import type { LapProfile } from '../../analysis/profile'
import { toLatLon, toLocal } from '../../domain/gpsLap'
import { fmtLapTime } from '../../domain/lapTime'
import type { LapTrace } from '../../domain/types'
import { fmtDate } from '../../lib/format'
import type { LatLon } from '../../lib/geo'

/** Herramientas del Crono GPS: repetición en el mapa, vídeo con los datos sobreimpresos, tarjeta para compartir y ficheros. */

export const fmtDelta = (ms: number) => `${ms > 0 ? '+' : ms < 0 ? '−' : ''}${(Math.abs(ms) / 1000).toFixed(2).replace('.', ',')}`

/** Comparte el fichero (en el móvil, a Fotos o WhatsApp) y, si no se puede, lo descarga. */
export async function saveFile(name: string, blob: Blob): Promise<void> {
  const file = new File([blob], name, { type: blob.type })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return
    }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}

/** Encaja un recorrido en un cuadrado de 0 a 1, con el norte arriba y sin deformarlo. */
export function fitPath(x: number[], z: number[]) {
  const minX = Math.min(...x)
  const maxX = Math.max(...x)
  const minZ = Math.min(...z)
  const maxZ = Math.max(...z)
  const size = Math.max(maxX - minX, maxZ - minZ) || 1
  const to = (px: number, pz: number): [number, number] => [(px - (minX + maxX) / 2) / size + 0.5, 0.5 - (pz - (minZ + maxZ) / 2) / size]
  return { to, path: x.map((v, i) => to(v, z[i])) }
}

/** Dónde estaba el coche (y a qué velocidad) a los `ms` de la vuelta. */
export function atTime(p: LapProfile, ms: number) {
  let lo = 0
  let hi = p.t.length - 1
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1
    if (p.t[mid] <= ms) lo = mid
    else hi = mid
  }
  const k = Math.max(0, Math.min(1, (ms - p.t[lo]) / (p.t[hi] - p.t[lo] || 1)))
  const mix = (a: number[]) => a[lo] + (a[hi] - a[lo]) * k
  return { x: mix(p.x), z: mix(p.z), kmh: mix(p.speed) }
}

/** Lo que se pinta encima del vídeo. */
export interface Hud {
  kmh: number
  lapMs: number
  lapNo: number
  deltaMs?: number
  gLat: number
  gLon: number
  path?: [number, number][]
  dot?: [number, number]
}

const FONT = "'DIN Condensed', Bahnschrift, 'Avenir Next Condensed', 'Arial Narrow', sans-serif"

function drawPath(ctx: CanvasRenderingContext2D, path: [number, number][], x: number, y: number, size: number, width: number) {
  ctx.beginPath()
  path.forEach(([px, py], i) => (i ? ctx.lineTo(x + px * size, y + py * size) : ctx.moveTo(x + px * size, y + py * size)))
  ctx.lineWidth = width
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#fff'
  ctx.stroke()
}

function dotAt(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, 7)
  ctx.fillStyle = color
  ctx.fill()
}

function drawHud(ctx: CanvasRenderingContext2D, w: number, h: number, d: Hud) {
  const u = Math.min(w, h) / 100
  const dark = 'rgba(10,11,13,0.72)'
  const box = (x: number, y: number, bw: number, bh: number, color = dark) => {
    ctx.fillStyle = color
    ctx.fillRect(x, y, bw, bh)
  }
  const text = (t: string, x: number, y: number, size: number, color = '#fff', align: CanvasTextAlign = 'left') => {
    ctx.font = `700 ${size * u}px ${FONT}`
    ctx.fillStyle = color
    ctx.textAlign = align
    ctx.fillText(t, x, y)
  }
  box(3 * u, 3 * u, 46 * u, 18 * u)
  text(`VUELTA ${d.lapNo}`, 5 * u, 8 * u, 4, '#c6f22e')
  text(fmtLapTime(Math.round(d.lapMs)), 5 * u, 18 * u, 11)
  if (d.deltaMs !== undefined) {
    box(3 * u, 22 * u, 24 * u, 8 * u, d.deltaMs > 0 ? '#d1102f' : '#1f9d4a')
    text(fmtDelta(d.deltaMs), 15 * u, 28 * u, 6, '#fff', 'center')
  }
  box(3 * u, h - 21 * u, 32 * u, 18 * u)
  text(String(Math.round(d.kmh)), 25 * u, h - 7 * u, 14, '#fff', 'right')
  text('km/h', 26 * u, h - 7 * u, 4, '#c6f22e')
  // fuerzas G: el punto se va hacia donde te empuja el coche
  const cx = w - 14 * u
  const cy = h - 14 * u
  const clamp = (v: number) => Math.max(-1.4, Math.min(1.4, v))
  dotAt(ctx, cx, cy, 10 * u, dark)
  dotAt(ctx, cx + (clamp(d.gLat) / 1.4) * 9 * u, cy + (clamp(d.gLon) / 1.4) * 9 * u, 1.6 * u, '#ff2d78')
  if (d.path?.length) {
    const size = 24 * u
    box(w - size - 5 * u, 3 * u, size + 2 * u, size + 2 * u)
    drawPath(ctx, d.path, w - size - 4 * u, 4 * u, size, 0.7 * u)
    if (d.dot) dotAt(ctx, w - size - 4 * u + d.dot[0] * size, 4 * u + d.dot[1] * size, 1.3 * u, '#c6f22e')
  }
}

const videoType = () => ['video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t))
export const videoName = (type: string) => `vuelta-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${type.includes('mp4') ? 'mp4' : 'webm'}`

function record(canvas: HTMLCanvasElement, audio: MediaStreamTrack[]) {
  const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...audio])
  const type = videoType()
  const rec = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 8_000_000 } : undefined)
  const chunks: Blob[] = []
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
  rec.start(1000)
  return () =>
    new Promise<Blob>((done) => {
      rec.onstop = () => done(new Blob(chunks, { type: rec.mimeType }))
      rec.stop()
    })
}

async function openCamera(facingMode: 'environment' | 'user', width: number, audio: boolean) {
  const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode, width: { ideal: width } }, audio })
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.srcObject = media
  await video.play()
  return { media, video }
}
const stopAll = (m: MediaStream) => m.getTracks().forEach((t) => t.stop())

/**
 * Graba con la cámara trasera y los datos encima mientras ruedas; con `both`, además tu cara en una esquina con la delantera.
 * Muchos móviles (el iPhone entre ellos) no dejan usar las dos a la vez: entonces se queda solo la trasera y `dual` vale false.
 * `stop()` entrega el vídeo.
 */
export async function startCamera(hud: () => Hud, both = false) {
  let back = await openCamera('environment', 1280, true)
  let face: Awaited<ReturnType<typeof openCamera>> | undefined
  if (both) {
    face = await openCamera('user', 640, false).catch(() => undefined)
    // si abrir la delantera ha apagado la trasera, se renuncia a la cara y se vuelve a abrir la trasera
    await new Promise((r) => setTimeout(r, 400))
    const main = back.media.getVideoTracks()[0]
    if (face && (main.muted || main.readyState === 'ended')) {
      stopAll(face.media)
      face = undefined
      stopAll(back.media)
      back = await openCamera('environment', 1280, true)
    }
  }
  const { media, video } = back
  const canvas = document.createElement('canvas')
  canvas.width = video.videoWidth || 1280
  canvas.height = video.videoHeight || 720
  const ctx = canvas.getContext('2d')!
  let raf = 0
  const draw = () => {
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    const f = face?.video
    if (f?.videoWidth) {
      // tu cara arriba a la derecha, como espejo y con marco
      const w = Math.round(canvas.width * 0.24)
      const h = Math.round((w * f.videoHeight) / f.videoWidth)
      const x = canvas.width - w - Math.round(canvas.width * 0.025)
      const y = Math.round(canvas.width * 0.025)
      ctx.save()
      ctx.translate(x + w, y)
      ctx.scale(-1, 1)
      ctx.drawImage(f, 0, 0, w, h)
      ctx.restore()
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'
      ctx.lineWidth = Math.max(2, canvas.width / 400)
      ctx.strokeRect(x, y, w, h)
    }
    drawHud(ctx, canvas.width, canvas.height, hud())
    raf = requestAnimationFrame(draw)
  }
  draw()
  const stopRecording = record(canvas, media.getAudioTracks())
  const release = () => {
    cancelAnimationFrame(raf)
    stopAll(media)
    if (face) stopAll(face.media)
  }
  return {
    dual: !!face,
    release,
    async stop() {
      const blob = await stopRecording()
      release()
      return blob
    },
  }
}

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
        const now = atTime(lap.profile, ms)
        const before = atTime(lap.profile, Math.max(0, ms - 500))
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
        const check = () => (v.currentTime >= until || v.ended ? done() : void requestAnimationFrame(check))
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
      <label class="field">Vídeo de la vuelta {lap.lap} ({fmtLapTime(lap.ms)})
        <input
          type="file"
          accept="video/*"
          onChange={(e) => {
            const f = (e.currentTarget as HTMLInputElement).files?.[0]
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
          <p class="muted">Pausa el vídeo justo al cruzar la salida y márcalo; luego afina con los botones mirando los datos encima. Empieza en el segundo {start.toFixed(1).replace('.', ',')}.</p>
          <div class="actions" role="group" aria-label="Afinar el comienzo de la vuelta">
            {[-1, -0.1, 0.1, 1].map((d) => (
              <button type="button" disabled={busy} onClick={() => nudge(d)}>{`${d > 0 ? '+' : '−'}${String(Math.abs(d)).replace('.', ',')} s`}</button>
            ))}
          </div>
          <div class="actions">
            <button type="button" disabled={busy} onClick={() => setStart(video.current?.currentTime ?? 0)}>La vuelta empieza aquí</button>
            <button type="button" class="primary" disabled={busy} onClick={() => void exportVideo()}>{busy ? 'Exportando… (dura lo que la vuelta)' : 'Exportar con datos'}</button>
            {out && <button type="button" class="primary" onClick={() => void saveFile(videoName(out.type), out)}>Guardar vídeo</button>}
          </div>
        </>
      )}
      {error && <p class="errors" role="alert">{error}</p>}
    </div>
  )
}

/** Repetición en el mapa: dos vueltas a la vez, cada una con su punto, vista desde arriba o tumbada (3D). */
export function Replay({ laps }: { laps: LapTrace[] }) {
  const [aId, setAId] = useState(laps[0].id)
  const [bId, setBId] = useState(laps[1]?.id ?? '')
  const [t, setT] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [rate, setRate] = useState(1)
  const [tilt, setTilt] = useState(false)
  const a = laps.find((l) => l.id === aId) ?? laps[0]
  const b = laps.find((l) => l.id === bId && l.id !== a.id)
  const end = Math.max(a.ms, b?.ms ?? 0)
  const map = fitPath(a.profile.x, a.profile.z)
  // las dos vueltas pueden tener orígenes distintos: la segunda se desplaza a los metros de la primera
  const off = a.profile.origin && b?.profile.origin ? toLocal(a.profile.origin, b.profile.origin[0], b.profile.origin[1]) : { x: 0, z: 0 }

  useEffect(() => {
    if (!playing) return
    let raf = 0
    let last = performance.now()
    const step = (now: number) => {
      const dt = now - last
      last = now
      setT((v) => Math.min(end, v + dt * rate))
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [playing, rate, end])
  useEffect(() => {
    if (t >= end) setPlaying(false)
  }, [t, end])

  const A = atTime(a.profile, Math.min(t, a.ms))
  const B = b && atTime(b.profile, Math.min(t, b.ms))
  const at = (x: number, z: number) => {
    const [px, py] = map.to(x, z)
    return { cx: px * 100, cy: py * 100 }
  }
  const pick = (value: string, set: (v: string) => void, label: string, none?: boolean) => (
    <label class="field">{label}
      <select value={value} onChange={(e) => { set((e.currentTarget as HTMLSelectElement).value); setT(0) }}>
        {none && <option value="">Ninguna</option>}
        {laps.map((l) => <option value={l.id}>{`${fmtLapTime(l.ms)} · ${fmtDate(l.date)} · vuelta ${l.lap}`}</option>)}
      </select>
    </label>
  )

  return (
    <div class="crono-replay">
      <div class="ana-pick">
        {pick(a.id, setAId, 'Coche verde')}
        {pick(b?.id ?? '', setBId, 'Coche rosa', true)}
      </div>
      <div class={`crono-stage${tilt ? ' tilt' : ''}`}>
        <svg viewBox="-6 -6 112 112" role="img" aria-label="Repetición de la vuelta sobre el mapa">
          <path class="road" d={map.path.map(([x, y], i) => `${i ? 'L' : 'M'}${(x * 100).toFixed(2)} ${(y * 100).toFixed(2)}`).join(' ')} />
          {B && <circle class="car b" r="2.4" {...at(B.x + off.x, B.z + off.z)} />}
          <circle class="car a" r="2.4" {...at(A.x, A.z)} />
        </svg>
      </div>
      <p class="crono-readout">
        <b>{fmtLapTime(Math.round(t))}</b>
        <span class="a">{Math.round(A.kmh)} km/h</span>
        {B && <span class="b">{Math.round(B.kmh)} km/h</span>}
      </p>
      <input class="crono-scrub" type="range" min="0" max={end} step="50" value={t} aria-label="Momento de la vuelta" onInput={(e) => { setPlaying(false); setT(Number((e.currentTarget as HTMLInputElement).value)) }} />
      <div class="actions">
        <button type="button" class="primary" onClick={() => { if (t >= end) setT(0); setPlaying((p) => !p) }}>{playing ? 'Pausa' : 'Reproducir'}</button>
        <button type="button" aria-label={`Velocidad de reproducción ×${rate}`} onClick={() => setRate((r) => (r === 4 ? 1 : r * 2))}>×{rate}</button>
        <button type="button" aria-pressed={tilt} onClick={() => setTilt((v) => !v)}>{tilt ? 'Vista 2D' : 'Vista 3D'}</button>
      </div>
    </div>
  )
}

/** La tanda movida `dx` metros al este y `dz` al norte: el GPS del móvil suele llevar toda la tanda desviada lo mismo. */
export const shiftLaps = (laps: LapTrace[], dx: number, dz: number): LapTrace[] =>
  laps.map((l) => (l.profile.origin ? { ...l, profile: { ...l.profile, origin: toLatLon(l.profile.origin, dx, dz) } } : l))

/**
 * Corrige a mano la línea de la tanda cuando el GPS la deja corrida: se ve encima del mapa del circuito (o de tu mejor vuelta de otro día)
 * y se mueve con las flechas, metro a metro. Se mueven todas las vueltas de la tanda a la vez.
 */
export function TraceAdjust({ laps, guide, onSave }: { laps: LapTrace[]; guide: LatLon[]; onSave: (moved: LapTrace[]) => Promise<void> }) {
  const [d, setD] = useState({ x: 0, z: 0 })
  const [step, setStep] = useState(1)
  const [busy, setBusy] = useState(false)
  const lap = laps[0]
  const o = lap.profile.origin!
  const g = guide.map((p) => toLocal(o, p[0], p[1]))
  const map = fitPath(g.map((p) => p.x), g.map((p) => p.z))
  const line = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${(x * 100).toFixed(2)} ${(y * 100).toFixed(2)}`).join(' ')
  const move = (x: number, z: number) => setD((v) => ({ x: v.x + x * step, z: v.z + z * step }))
  const off = Math.round(Math.hypot(d.x, d.z))

  return (
    <div class="crono-adjust">
      <div class="crono-stage">
        <svg viewBox="-6 -6 112 112" role="img" aria-label="Tu vuelta encima del mapa del circuito">
          <path class="road" d={line(map.path)} />
          <path class="lap" d={line(lap.profile.x.map((x, i) => map.to(x + d.x, lap.profile.z[i] + d.z)))} />
        </svg>
      </div>
      <p class="muted">La línea verde es tu vuelta y la gris, el circuito. Muévela hasta que encajen. {off ? `Movida ${off} m.` : ''}</p>
      <div class="crono-pad" role="group" aria-label="Mover la vuelta">
        <button type="button" class="up" aria-label="Mover al norte" onClick={() => move(0, 1)}>▲</button>
        <button type="button" class="left" aria-label="Mover al oeste" onClick={() => move(-1, 0)}>◀</button>
        <button type="button" class="step" aria-label={`Paso de ${step} metros`} onClick={() => setStep((s) => (s === 1 ? 5 : 1))}>{step} m</button>
        <button type="button" class="right" aria-label="Mover al este" onClick={() => move(1, 0)}>▶</button>
        <button type="button" class="down" aria-label="Mover al sur" onClick={() => move(0, -1)}>▼</button>
      </div>
      <div class="actions">
        <button type="button" class="primary" disabled={!off || busy} onClick={() => { setBusy(true); void onSave(shiftLaps(laps, d.x, d.z)).then(() => setD({ x: 0, z: 0 })).finally(() => setBusy(false)) }}>Guardar posición</button>
        <button type="button" disabled={!off || busy} onClick={() => setD({ x: 0, z: 0 })}>Deshacer</button>
      </div>
    </div>
  )
}

/** Tarjeta con tu mejor vuelta de la sesión, para guardarla o compartirla. */
export async function shareCard(info: { circuit: string; car: string; date: string; lap: LapTrace; laps: number; maxKmh?: number; sectors: number[] }): Promise<Blob> {
  const c = document.createElement('canvas')
  c.width = 1080
  c.height = 1350
  const ctx = c.getContext('2d')!
  const bg = ctx.createRadialGradient(270, 160, 0, 270, 160, 1300)
  bg.addColorStop(0, '#1796b5')
  bg.addColorStop(1, '#06415a')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, c.width, c.height)
  const text = (t: string, x: number, y: number, size: number, color: string) => {
    ctx.font = `700 ${size}px Impact, ${FONT}`
    ctx.fillStyle = color
    ctx.textAlign = 'center'
    ctx.fillText(t, x, y, 960)
  }
  ctx.fillStyle = '#f6c915'
  ctx.fillRect(40, 60, 1000, 150)
  text(info.circuit.toUpperCase(), 540, 172, 104, '#101113')
  text(`${info.car.toUpperCase()} · ${fmtDate(info.date)}`, 540, 280, 48, '#fff')
  drawPath(ctx, fitPath(info.lap.profile.x, info.lap.profile.z).path, 240, 330, 600, 16)
  ctx.fillStyle = '#101113'
  ctx.fillRect(40, 970, 1000, 230)
  text('MEJOR VUELTA', 540, 1030, 42, '#c6f22e')
  text(fmtLapTime(info.lap.ms), 540, 1170, 150, '#fff')
  const extra = [`${info.laps} ${info.laps === 1 ? 'VUELTA' : 'VUELTAS'}`, info.maxKmh ? `${Math.round(info.maxKmh)} KM/H` : '', info.sectors.map((s, i) => `S${i + 1} ${(s / 1000).toFixed(2)}`).join('  ')].filter(Boolean)
  text(extra.join(' · '), 540, 1262, 40, '#fff')
  text('RACELIFE', 540, 1322, 34, '#f6c915')
  return new Promise((done, fail) => c.toBlob((b) => (b ? done(b) : fail(new Error('No se pudo crear la imagen.'))), 'image/png'))
}
