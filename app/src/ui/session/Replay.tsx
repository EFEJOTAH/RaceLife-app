import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { pedalMarks, pedalRuns, type Pedal } from '../../analysis/pedalMarks'
import type { LapProfile } from '../../analysis/profile'
import { momentAt } from '../../analysis/replay'
import { fmtLapTime } from '../../domain/lapTime'
import type { LapTrace } from '../../domain/types'
import { findLapVideo, onboardAvailable, onboardOn, setOnboard, type LapVideo } from '../../telemetry/onboard'
import { georeference, tilesAlong, tilesFor, type Georef } from '../../analysis/georef'
import { traceFromRoads } from '../../analysis/trackFit'
import { georefOnPhoto } from '../../analysis/satFit'
import { anchorsFor, corrected } from '../../analysis/georefFix'

import { listCircuits, saveCircuit } from '../../db/repo'
import { applyTrace } from '../../osm/apply'
import { fetchTrack, overpass, searchPlaces } from '../../osm/client'
import type { Place } from '../../osm/types'
import { parseOverpassWays, pickTrace } from '../../osm/parse'

// los circuitos que van por carreteras públicas no están marcados como pista, pero sí como relación «circuit»
async function trackAt(place: Place, name: string) {
  try {
    return await fetchTrack(place, 'circuit', name)
  } catch (e) {
    const t = pickTrace(parseOverpassWays(await overpass(`[out:json][timeout:25];relation["type"="circuit"](around:6000,${place.lat},${place.lon});way(r);out geom;`)))
    if (!t) throw e
    return t
  }
}
import { useLive } from './useLive'

// Fotos ya pedidas: se guardan en memoria para que estén listas antes de que el coche llegue y no se vuelvan a bajar.
const photos = new Map<string, HTMLImageElement>()
// Descarga real: cola con 16 fotos a la vez y en orden (primero las de poco detalle, que sacan el mapa enseguida). El porcentaje es fotos llegadas / fotos pedidas.
const progress = { total: 0, done: 0 }
const progressListeners = new Set<() => void>()
const progressStep = () => progressListeners.forEach((l) => l())
const queue: string[] = []
let inFlight = 0
function pump(): void {
  while (inFlight < 16 && queue.length) {
    const url = queue.shift()!
    const img = new Image()
    img.crossOrigin = 'anonymous' // igual que la pide el 3D: así es la misma descarga
    const finish = (ok: boolean) => {
      if (!ok) photos.delete(url) // sin internet o sin foto ahí: se volverá a intentar
      progress.done++
      inFlight--
      progressStep()
      pump()
    }
    img.onload = () => finish(true)
    img.onerror = () => finish(false)
    inFlight++
    img.src = url
    photos.set(url, img)
  }
}
function preload(urls: string[]): void {
  for (const url of urls) {
    if (photos.has(url) || queue.includes(url)) continue
    if (photos.size > 6000) photos.delete(photos.keys().next().value!)
    if (progress.done >= progress.total) { progress.total = 0; progress.done = 0 } // tanda nueva
    progress.total++
    queue.push(url)
  }
  pump()
  progressStep()
}
/** Porcentaje de la descarga del satélite en curso; undefined si no hay ninguna. */
function SatProgress() {
  const [, tick] = useState(0)
  useEffect(() => {
    const l = () => tick((n) => n + 1)
    progressListeners.add(l)
    return () => void progressListeners.delete(l)
  }, [])
  if (progress.total === 0 || progress.done >= progress.total) return null
  const pct = Math.floor((progress.done / progress.total) * 100)
  return <div class="rp-note" role="status" aria-live="polite">Descargando el mapa satélite… {pct} % <progress max={100} value={pct} /></div>
}
/** Tres capas: todo el circuito con poco detalle (sale enseguida), sus alrededores con bastante y la pista con el máximo que haya (donde no hay, se ve la de debajo). */
function satelliteTiles(g: Georef, p: LapProfile) {
  const pad = 350
  return {
    far: tilesFor(g, Math.min(...p.x) - pad, Math.max(...p.x) + pad, Math.min(...p.z) - pad, Math.max(...p.z) + pad, 80),
    near: tilesAlong(g, p.x, p.z, 170, 16),
    sharp: tilesAlong(g, p.x, p.z, 90, 40, 19),
    ultra: tilesAlong(g, p.x, p.z, 60, 70, 20), // el máximo de Esri; donde no hay foto a ese detalle se ve la de debajo
  }
}
const SAT_KEY = 'racelife.replay.sat'
function savedSat(): boolean {
  try {
    return localStorage.getItem(SAT_KEY) === '1'
  } catch {
    return false
  }
}
// el trazado de la variante que se conduce, sacado del asfalto del mapa la primera vez
const fittedKey = (circuitId: string) => `racelife.replay.trace.${circuitId}`
function savedFit(circuitId: string): [number, number][] | undefined {
  try {
    return JSON.parse(localStorage.getItem(fittedKey(circuitId)) ?? 'null') ?? undefined
  } catch {
    return undefined
  }
}
/** El asfalto de pista alrededor de un trazado. Primero el servidor de OpenStreetMap, que contesta en un segundo; Overpass va saturado a ratos y queda de reserva. */
async function roadsAround(trace: [number, number][]): Promise<[number, number][][]> {
  const lat = trace.map((p) => p[0]), lon = trace.map((p) => p[1]), pad = 0.006
  const [s, w, n, e] = [Math.min(...lat) - pad, Math.min(...lon) - pad, Math.max(...lat) + pad, Math.max(...lon) + pad]
  const wanted = (t: Record<string, string> = {}) => t.highway === 'raceway' && t.sport !== 'karting' && !/kart|rally|pit/i.test(t.name ?? '')
  try {
    const res = await fetch(`https://api.openstreetmap.org/api/0.6/map.json?bbox=${w},${s},${e},${n}`, { signal: AbortSignal.timeout(20_000) })
    if (!res.ok) throw new Error(String(res.status))
    const { elements } = (await res.json()) as { elements: { type: string; id: number; lat: number; lon: number; nodes?: number[]; tags?: Record<string, string> }[] }
    const nodes = new Map(elements.filter((x) => x.type === 'node').map((x) => [x.id, [x.lat, x.lon] as [number, number]]))
    return elements.filter((x) => x.type === 'way' && wanted(x.tags)).map((x) => x.nodes!.map((id) => nodes.get(id)).filter((p) => p !== undefined))
  } catch {
    const data = await overpass(`[out:json][timeout:25];way["highway"="raceway"](${s},${w},${n},${e});out geom;`)
    return parseOverpassWays(data).filter((x) => wanted(x.tags)).map((x) => x.points as [number, number][])
  }
}
const tried = new Set<string>() // circuitos de los que ya se ha buscado el trazado solo
// como llaman los juegos a circuitos que en el mapa tienen otro nombre
const REAL_NAMES: [RegExp, string][] = [
  [/bathurst/i, 'Mount Panorama Circuit'], [/\bspa\b/i, 'Circuit de Spa-Francorchamps'], [/monza/i, 'Autodromo Nazionale Monza'],
  [/imola/i, 'Autodromo Enzo e Dino Ferrari'], [/n[uü]rburg/i, 'Nürburgring'], [/laguna/i, 'WeatherTech Raceway Laguna Seca'],
  [/suzuka/i, 'Suzuka International Racing Course'], [/red ?bull/i, 'Red Bull Ring'], [/mugello/i, 'Autodromo del Mugello'],
]
const realName = (name: string) => REAL_NAMES.find(([re]) => re.test(name))?.[1] ?? name
function placed(p: LapProfile, g: Georef): LapProfile {
  const pts = p.x.map((x, k) => g.place(x, p.z[k]))
  return { ...p, x: pts.map((q) => q[0]), z: pts.map((q) => q[1]) }
}

const CAMS = { chase: 'Persecución', far: 'Persecución lejana', cockpit: 'Cabina', top: 'Aérea' }
type Cam = keyof typeof CAMS
const SPEEDS = [0.5, 1, 2, 4]

function mainColor(): string {
  return getComputedStyle(document.documentElement).getPropertyValue('--lime').trim() || '#c6f22e'
}

/** Repetición de una vuelta guardada: el coche por su trazada en 2D o 3D, con la referencia de fantasma y la cámara a bordo si se grabó. */
export function Replay({ lap, refLap, ms, setMs }: { lap: LapTrace; refLap?: LapTrace; ms: number; setMs: (v: number | ((old: number) => number)) => void }) {
  const [view, setView] = useState<'2D' | '3D'>('2D')
  const [cam, setCam] = useState<Cam>('far')
  const [rate, setRate] = useState(1)
  const [playing, setPlaying] = useState(false)
  const [broken, setBroken] = useState(false)
  const [video, setVideo] = useState<LapVideo & { url: string }>()
  const film = useRef<HTMLVideoElement>(null)
  const [big, setBig] = useState(false)
  const [recording, setRecording] = useState(onboardOn())
  const [sat, setSat] = useState(savedSat)
  const [finding, setFinding] = useState<'busy' | string>()
  const [query, setQuery] = useState<string>()
  const circuits = useLive(listCircuits)
  const circuit = circuits?.find((c) => c.id === lap.circuitId)
  const trace = circuit?.traceSource === 'osm' || circuit?.traceSource === 'manual' ? circuit.trace : undefined
  const [fitted, setFitted] = useState(0)
  const rough = useMemo(() => {
    if (!sat || !trace) return undefined
    const own = savedFit(lap.circuitId)
    return georeference(lap.profile, trace) ?? (own && georeference(lap.profile, own))
  }, [sat, trace, lap.id, fitted])
  // si el trazado guardado es de otra variante (Indy frente a GP), se busca la buena en el asfalto de alrededor, sin preguntar
  // en cuanto están las fotos, la trazada se ajusta al asfalto; hasta entonces, o si no se puede, vale el encaje con el mapa
  const [onPhoto, setOnPhoto] = useState<{ lap: string; g: Georef }>()
  useEffect(() => {
    if (!rough || !trace || !circuit) return
    let off = false
    const line = georeference(lap.profile, trace) ? trace : savedFit(lap.circuitId)
    if (!line) return
    void georefOnPhoto(lap.profile, line, circuit.id).then((g) => { if (g && !off) setOnPhoto({ lap: lap.id, g }) }, () => undefined)
    return () => { off = true }
  }, [rough, trace, fitted, circuit?.id, lap.id])
  const base = rough && onPhoto?.lap === lap.id ? onPhoto.g : rough
  const geo = useMemo(() => base && corrected(base, anchorsFor(circuit?.name ?? '')), [base, circuit?.name])
  const misfit = sat && !!trace && !geo
  useEffect(() => {
    if (!misfit || !trace) return
    let gone = false
    setFinding('busy')
    roadsAround(trace)
      .then((roads) => {
        if (gone) return
        const found = traceFromRoads(lap.profile, roads)
        setFinding(undefined)
        if (!found || !georeference(lap.profile, found)) return
        localStorage.setItem(fittedKey(lap.circuitId), JSON.stringify(found))
        setFitted((n) => n + 1)
      })
      .catch((e) => !gone && setFinding(e instanceof Error ? e.message : 'No se pudo buscar el circuito.'))
    return () => {
      gone = true
    }
  }, [misfit, lap.id])
  const shownLap = useMemo(() => (geo ? placed(lap.profile, geo) : lap.profile), [geo, lap.id])
  // la referencia usa el mismo encaje: es el mismo circuito en el mismo juego
  const shownRef = useMemo(() => (geo && refLap ? placed(refLap.profile, geo) : refLap?.profile), [geo, refLap?.id])
  useEffect(() => {
    if (!geo) return
    const t = satelliteTiles(geo, shownLap)
    preload([...t.far, ...t.near, ...t.sharp].map((x) => x.url)) // la capa «ultra» se pide sola al acercar la vista: precargarla toda sería enorme
  }, [geo, shownLap])
  const toggleSat = () => {
    try {
      localStorage.setItem(SAT_KEY, sat ? '0' : '1')
    } catch {
      // sin almacenamiento: dura hasta cerrar la app
    }
    setSat(!sat)
  }
  const findTrack = async () => {
    if (!circuit) return
    setFinding('busy')
    try {
      const name = query?.trim() || realName(circuit.name)
      const place = (await searchPlaces(name))[0]
      if (!place) throw new Error('No encuentro ese sitio en el mapa. Prueba con su nombre real.')
      await saveCircuit(applyTrace(circuit, await trackAt(place, name)))
      setFinding(undefined)
    } catch (e) {
      setFinding(e instanceof Error ? e.message : 'No se pudo buscar el circuito.')
    }
  }
  // con el satélite puesto y sin trazado real, lo busca solo (una vez por circuito y sesión); si falla, queda el aviso con el botón
  useEffect(() => {
    if (!sat || trace || !circuit || tried.has(circuit.id)) return
    tried.add(circuit.id)
    void findTrack()
  }, [sat, trace, circuit?.id])
  const now = useRef({ ms: 0, cam })
  now.current = { ms, cam }
  const total = lap.profile.t[lap.profile.t.length - 1] || lap.ms
  const m = momentAt(lap.profile, ms)

  useEffect(() => {
    let url: string | undefined, gone = false
    findLapVideo(lap.ms, lap.at).then((v) => {
      if (!v || gone) return
      url = URL.createObjectURL(v.blob)
      setVideo({ ...v, url })
    }, () => undefined)
    return () => {
      gone = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [lap.id])

  useEffect(() => {
    if (!playing) return
    let frame = 0, last = performance.now()
    const tick = (t: number) => {
      const dt = (t - last) * rate
      last = t
      setMs((v) => Math.min(total, v + dt))
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, rate, total])
  useEffect(() => {
    if (ms >= total) setPlaying(false)
  }, [ms, total])

  // el vídeo va a su aire y solo se recoloca si se separa del reloj de la repetición
  useEffect(() => {
    const v = film.current
    if (!v || !video) return
    const want = (video.offsetMs + ms) / 1000
    v.playbackRate = rate
    if (Math.abs(v.currentTime - want) > (playing ? 0.25 : 0.04)) v.currentTime = want
    if (playing && v.paused) void v.play().catch(() => undefined)
    if (!playing && !v.paused) v.pause()
  }, [ms, playing, rate, video])

  const toggle = () => {
    if (!playing && ms >= total) setMs(0)
    setPlaying(!playing)
  }

  return (
    <div class="panel rp">
      <div class="rp-stage">
        {view === '3D' && !broken
          ? <Scene lap={shownLap} refLap={shownRef} geo={geo} state={now} onError={() => setBroken(true)} />
          : <Plan lap={shownLap} refLap={shownRef} geo={geo} ms={ms} />}
        <div class="rp-sat">
          <label>Vista satélite <input type="checkbox" role="switch" checked={sat} onChange={toggleSat} /></label>
          {sat && <SatProgress />}
          {sat && !geo && circuits && (
            <div class="rp-note" role="status">
              {!trace ? 'Me falta el trazado real de este circuito.' : 'Esta vuelta no encaja con el trazado que tengo de este circuito.'}
              {circuit && <input type="text" aria-label="Nombre real del circuito" value={query ?? realName(circuit.name)} onInput={(e) => setQuery(e.currentTarget.value)} />}
              <button type="button" disabled={finding === 'busy' || !circuit} onClick={findTrack}>{finding === 'busy' ? 'Buscando…' : trace ? 'Buscarlo otra vez' : 'Buscarlo en el mapa'}</button>
              {finding && finding !== 'busy' && <small>{finding}</small>}
            </div>
          )}
          {geo && <small class="rp-credit">Imágenes: Esri, Maxar</small>}
        </div>
        <div class="rp-mode coach-chips">
          {(['2D', '3D'] as const).map((v) => <button type="button" key={v} aria-pressed={view === v} onClick={() => setView(v)}>{v}</button>)}
        </div>
        <div class="rp-hud">
          <b>{Math.round(m.kmh)}<small>km/h</small></b>
          <b>{m.gear > 0 ? m.gear : m.gear < 0 ? 'R' : 'N'}<small>marcha</small></b>
          <i class="gas"><u style={{ height: `${m.gas * 100}%` }} /></i>
          <i class="brake"><u style={{ height: `${m.brake * 100}%` }} /></i>
          <svg viewBox="-12 -12 24 24" style={{ transform: `rotate(${m.steer * 450}deg)` }} aria-hidden="true"><circle r="10" fill="none" stroke="currentColor" stroke-width="2.5" /><path d="M-10 0H10M0 0V10" stroke="currentColor" stroke-width="2.5" /></svg>
        </div>
        <figure class={`rp-film${big ? ' big' : ''}`}>
          <figcaption>Cámara a bordo{video && <button type="button" onClick={() => setBig(!big)}>{big ? 'Reducir' : 'Ampliar'}</button>}</figcaption>
          {video ? <video ref={film} src={video.url} muted playsInline /> : (
            <div class="rp-novideo">
              {!onboardAvailable() ? 'La grabación de vueltas solo funciona en la app de Windows.'
                : recording ? 'Grabación activada. Esta vuelta es de antes: el vídeo saldrá en la próxima vuelta completa que des.'
                : <>Esta vuelta no se grabó. Se graba tu pantalla principal mientras conduces.<button type="button" onClick={() => { setOnboard(true); setRecording(true) }}>Grabar mis vueltas</button></>}
            </div>
          )}
        </figure>
      </div>
      <div class="rp-bar">
        <button type="button" onClick={() => { setPlaying(false); setMs(0) }} aria-label="Volver al principio">⏮</button>
        <button type="button" class="primary" onClick={toggle} aria-label={playing ? 'Pausa' : 'Ver vuelta'} title={playing ? 'Pausa' : 'Ver vuelta'}>{playing ? '⏸' : '▶'}</button>
        <input type="range" min="0" max={total} step="10" value={ms} aria-label="Momento de la vuelta" onInput={(e) => setMs(Number((e.currentTarget as HTMLInputElement).value))} />
        <span class="rp-time">{fmtLapTime(Math.round(ms))} / {fmtLapTime(total)}</span>
        <select aria-label="Velocidad de la repetición" value={rate} onChange={(e) => setRate(Number((e.currentTarget as HTMLSelectElement).value))}>
          {SPEEDS.map((s) => <option value={s}>{s}×</option>)}
        </select>
        {view === '3D' && (
          <select aria-label="Cámara" value={cam} onChange={(e) => setCam((e.currentTarget as HTMLSelectElement).value as Cam)}>
            {(Object.keys(CAMS) as Cam[]).map((c) => <option value={c}>{CAMS[c]}</option>)}
          </select>
        )}
      </div>
    </div>
  )
}

const PEDAL_COLOR: Record<Pedal, string> = { brake: '#ff453a', gas: '#30d158', coast: '#f5b83d' }
const MARKS = { brake: ['Frenada', '#ff453a'], release: ['Suelta', '#f5b83d'], gas: ['Acelerador', '#30d158'] } as const

function Plan({ lap, refLap, geo, ms }: { lap: LapProfile; refLap?: LapProfile; geo?: Georef; ms: number }) {
  const [zoom, setZoom] = useState(4)
  const [follow, setFollow] = useState(true)
  const [marks, setMarks] = useState(true)
  const [pan, setPan] = useState<[number, number]>()
  const svg = useRef<SVGSVGElement>(null)
  const minX = Math.min(...lap.x), maxX = Math.max(...lap.x), minZ = Math.min(...lap.z), maxZ = Math.max(...lap.z)
  const size = Math.max(maxX - minX, maxZ - minZ) * 1.12 + 1
  const runs = useMemo(() => pedalRuns(lap), [lap])
  const points = useMemo(() => pedalMarks(lap), [lap])
  const tiles = useMemo(() => geo && satelliteTiles(geo, lap), [geo, lap])
  const me = momentAt(lap, ms)
  const ghost = refLap && momentAt(refLap, ms)
  const span = size / zoom
  const [cx, cz] = follow && zoom > 1 ? [me.x, me.z] : pan ?? [(minX + maxX) / 2, (minZ + maxZ) / 2]
  const u = span / 100 // una centésima de lo que se ve: los trazos no engordan al acercarse
  const pts = (p: LapProfile, from = 0, to = p.x.length - 1) => {
    let d = ''
    for (let k = from; k <= to; k++) d += `${p.x[k]},${p.z[k]} `
    return d
  }
  const drag = (e: PointerEvent) => {
    if (!e.buttons || !svg.current) return
    const w = svg.current.getBoundingClientRect()
    const k = span / Math.min(w.width, w.height)
    setFollow(false)
    setPan([cx - e.movementX * k, cz - e.movementY * k])
  }
  const line = { fill: 'none', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' } as const
  return (
    <>
      <svg ref={svg} class="rp-plan" viewBox={`${cx - span / 2} ${cz - span / 2} ${span} ${span}`} role="img" aria-label="Trazada de la vuelta vista desde arriba, coloreada según freno y acelerador"
        onPointerMove={drag} onWheel={(e) => { e.preventDefault(); setZoom((z) => Math.min(30, Math.max(1, z * (e.deltaY < 0 ? 1.2 : 1 / 1.2)))) }}>
        {geo && (
          <filter id="rp-crisp" color-interpolation-filters="sRGB">
            <feConvolveMatrix order="3" kernelMatrix="0 -0.3 0 -0.3 2.2 -0.3 0 -0.3 0" preserveAlpha="true" edgeMode="duplicate" />
            <feComponentTransfer>{['feFuncR', 'feFuncG', 'feFuncB'].map((F) => { const Tag = F as 'feFuncR'; return <Tag key={F} type="linear" slope="1.12" intercept="-0.035" /> })}</feComponentTransfer>
            <feColorMatrix type="saturate" values="1.18" />
          </filter>
        )}
        {geo
          ? <g filter="url(#rp-crisp)">{[...tiles!.far, ...[...(span < 1000 ? tiles!.near : []), ...(span < 700 ? tiles!.sharp : []), ...(span < 450 ? tiles!.ultra : [])].filter((t) => t.x < cx + span && t.x + t.w > cx - span && t.z < cz + span && t.z + t.h > cz - span)].map((t) => <image key={t.url} href={t.url} {...{ crossorigin: "anonymous" }} x={t.x} y={t.z} width={t.w} height={t.h} preserveAspectRatio="none" />)}</g>
          : <polyline {...line} points={pts(lap)} stroke="#272b33" stroke-width={Math.max(12, u * 2.5)} />}
        {refLap && <polyline {...line} points={pts(refLap)} stroke="rgba(255,255,255,.4)" stroke-width={u * 0.35} stroke-dasharray={`${u * 1.5} ${u}`} />}
        {runs.map((run) => <polyline key={run.from} {...line} points={pts(lap, run.from, run.to)} stroke={PEDAL_COLOR[run.pedal]} stroke-width={u * 0.7} />)}
        {marks && points.map((m) => <circle key={m.kind + m.i} cx={lap.x[m.i]} cy={lap.z[m.i]} r={u * 1.3} fill={MARKS[m.kind][1]} stroke="#fff" stroke-width={u * 0.3}><title>{MARKS[m.kind][0]}</title></circle>)}
        {ghost && <circle cx={ghost.x} cy={ghost.z} r={u} fill="#fff" opacity=".55" />}
        <circle cx={me.x} cy={me.z} r={u * 1.2} fill="var(--lime, #c6f22e)" stroke="#000" stroke-width={u * 0.3} />
      </svg>
      <div class="rp-zoom">
        <button type="button" aria-label="Acercar" onClick={() => setZoom(Math.min(30, zoom * 1.5))}>+</button>
        <button type="button" aria-label="Alejar" onClick={() => setZoom(Math.max(1, zoom / 1.5))}>−</button>
        <button type="button" aria-label="Ver la vuelta entera" onClick={() => { setZoom(1); setPan(undefined) }}>⛶</button>
      </div>
      <div class="rp-legend">
        <span><i style={{ background: PEDAL_COLOR.gas }} />gas</span><span><i style={{ background: PEDAL_COLOR.brake }} />freno</span><span><i style={{ background: PEDAL_COLOR.coast }} />sin pedales</span>
        {marks && (Object.values(MARKS)).map(([label, color]) => <span key={label}><i class="dot" style={{ background: color }} />{label}</span>)}
      </div>
      <div class="rp-toggles">
        <label>Referencias de frenada <input type="checkbox" role="switch" checked={marks} onChange={() => setMarks(!marks)} /></label>
        <label>Seguir el coche <input type="checkbox" role="switch" checked={follow} onChange={() => setFollow(!follow)} /></label>
      </div>
    </>
  )
}

function Scene({ lap, refLap, geo, state, onError }: { lap: LapProfile; refLap?: LapProfile; geo?: Georef; state: { current: { ms: number; cam: Cam } }; onError: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let stop = () => {}, gone = false
    import('three').then((T) => {
      const el = box.current
      if (gone || !el) return
      const renderer = new T.WebGLRenderer({ antialias: true })
      renderer.setPixelRatio(Math.min(2, devicePixelRatio))
      el.appendChild(renderer.domElement)
      const scene = new T.Scene()
      scene.background = new T.Color('#0a0b0d')
      scene.fog = new T.Fog('#0a0b0d', 120, 650)
      const camera = new T.PerspectiveCamera(55, 1, 0.5, 6000)
      scene.add(new T.HemisphereLight('#dfe6f0', '#14161a', 2.2))
      const sun = new T.DirectionalLight('#ffffff', 1.6)
      sun.position.set(200, 400, 100)
      scene.add(sun)

      // una cinta a lo largo de la trazada: sirve para el asfalto y para las líneas pintadas
      const ribbon = (p: LapProfile, from: number, to: number, y: number, color: string) => {
        const pos: number[] = [], idx: number[] = []
        const last = p.x.length - 1
        for (let i = 0; i <= last; i++) {
          const a = Math.max(0, i - 1), b = Math.min(last, i + 1)
          const dx = p.x[b] - p.x[a], dz = p.z[b] - p.z[a], n = Math.hypot(dx, dz) || 1
          for (const o of [from, to]) pos.push(p.x[i] - (dz / n) * o, y, p.z[i] + (dx / n) * o)
          if (i < last) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2)
        }
        const g = new T.BufferGeometry()
        g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
        g.setIndex(idx)
        g.computeVertexNormals()
        scene.add(new T.Mesh(g, new T.MeshBasicMaterial({ color, side: T.DoubleSide })))
      }
      const flat = () => {
        ribbon(lap, -7, 7, 0, '#272b33')
        ribbon(lap, -7, -6.7, 0.02, '#aab0bb')
        ribbon(lap, 6.7, 7, 0.02, '#aab0bb')
      }
      if (geo) {
        const loader = new T.TextureLoader()
        loader.setCrossOrigin('anonymous')
        const sat = satelliteTiles(geo, lap)
        const all = [...sat.far.map((t) => ({ t, y: -0.6 })), ...sat.near.map((t) => ({ t, y: -0.05 })), ...sat.sharp.map((t) => ({ t, y: -0.03 }))]
        let ok = 0, bad = 0, drawn = false
        // si ninguna foto llega (sin internet, mapa bloqueado) la pista se dibuja plana en vez de dejar todo negro
        const settle = () => { if (!drawn && !gone && ok === 0 && bad >= all.length) { drawn = true; flat() } }
        if (all.length === 0) flat()
        for (const { t, y } of all) {
          // hasta que llega su foto no se pinta: se ve la capa de debajo
          const mat = new T.MeshBasicMaterial({ color: '#2a2f38', visible: y < -0.5 })
          loader.load(t.url, (tex) => {
            ok++
            tex.colorSpace = T.SRGBColorSpace
            tex.anisotropy = renderer.capabilities.getMaxAnisotropy()
            mat.visible = true
            mat.map = tex
            mat.color.set('#ffffff')
            mat.needsUpdate = true
          }, undefined, () => { bad++; settle() })
          const ground = new T.Mesh(new T.PlaneGeometry(t.w, t.h), mat)
          ground.rotation.x = -Math.PI / 2
          ground.position.set(t.x + t.w / 2, y, t.z + t.h / 2)
          scene.add(ground)
        }
      } else {
        flat()
      }
      if (refLap) ribbon(refLap, -0.18, 0.18, 0.03, '#8e94a0')
      ribbon(lap, -0.3, 0.3, 0.04, mainColor())

      const car = (color: string, opacity: number) => {
        const g = new T.Mesh(new T.SphereGeometry(0.8, 24, 16).translate(0, 0.8, 0), new T.MeshBasicMaterial({ color, opacity, transparent: opacity < 1 }))
        scene.add(g)
        return g
      }
      const me = car(mainColor(), 1)
      const ghost = refLap ? car('#ffffff', 0.35) : undefined

      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
      lap.x.forEach((x, k) => { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, lap.z[k]); maxZ = Math.max(maxZ, lap.z[k]) })
      const size = Math.max(maxX - minX, maxZ - minZ)

      const resize = () => {
        const w = el.clientWidth || 1, h = el.clientHeight || 1
        renderer.setSize(w, h, false)
        camera.aspect = w / h
        camera.updateProjectionMatrix()
      }
      resize()
      const watch = new ResizeObserver(resize)
      watch.observe(el)

      let frame = 0, heading: number | undefined
      const draw = () => {
        const { ms, cam } = state.current
        const at = momentAt(lap, ms)
        me.position.set(at.x, 0, at.z)
        me.rotation.y = at.heading
        if (ghost && refLap) {
          const r = momentAt(refLap, ms)
          ghost.position.set(r.x, 0, r.z)
          ghost.rotation.y = r.heading
        }
        // la cámara sigue el giro con algo de retraso, por el camino corto
        heading = heading === undefined ? at.heading : heading + Math.atan2(Math.sin(at.heading - heading), Math.cos(at.heading - heading)) * 0.12
        const fx = Math.sin(heading), fz = Math.cos(heading)
        scene.fog = cam === 'top' ? null : scene.fog ?? new T.Fog('#0a0b0d', 120, 650)
        if (cam === 'top') {
          camera.position.set((minX + maxX) / 2, size * 1.1 + 50, (minZ + maxZ) / 2 + 1)
          camera.lookAt((minX + maxX) / 2, 0, (minZ + maxZ) / 2)
          me.scale.setScalar(Math.max(1, size / 120))
          ghost?.scale.setScalar(Math.max(1, size / 120))
        } else {
          me.scale.setScalar(1)
          ghost?.scale.setScalar(1)
          const [back, up, ahead] = cam === 'cockpit' ? [-0.2, 1.35, 30] : cam === 'chase' ? [8, 3, 10] : [17, 6.5, 16]
          camera.position.set(at.x - fx * back, up, at.z - fz * back)
          camera.lookAt(at.x + fx * ahead, 1, at.z + fz * ahead)
        }
        me.visible = cam !== 'cockpit'
        renderer.render(scene, camera)
        frame = requestAnimationFrame(draw)
      }
      draw()
      stop = () => {
        cancelAnimationFrame(frame)
        watch.disconnect()
        scene.traverse((o) => {
          const mesh = o as InstanceType<typeof T.Mesh>
          if (!mesh.isMesh) return
          mesh.geometry.dispose()
          const mat = mesh.material as InstanceType<typeof T.MeshBasicMaterial>
          mat.map?.dispose()
          mat.dispose()
        })
        renderer.dispose()
        renderer.forceContextLoss()
        renderer.domElement.remove()
      }
    }).catch(onError)
    return () => {
      gone = true
      stop()
    }
  }, [lap, refLap, geo])
  return <div class="rp-scene" ref={box} role="img" aria-label="Repetición de la vuelta en tres dimensiones" />
}
