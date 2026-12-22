import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { gapRuns, type GapKind } from '../../analysis/gapRuns'
import { pedalAt, pedalMarks, pedalRuns, type Pedal } from '../../analysis/pedalMarks'
import type { LapProfile } from '../../analysis/profile'
import { momentAt } from '../../analysis/replay'
import { fmtLapTime } from '../../domain/lapTime'
import type { LapTrace } from '../../domain/types'
import { findLapVideo, onboardAvailable, onboardOn, setOnboard, type LapVideo } from '../../telemetry/onboard'
import { georeference, tilesAlong, tilesFor, type Georef } from '../../analysis/georef'
import { realTraces } from '../../circuits/realTracks'
import { drawSatellite, onTiles, photo, preload, warmUp, zoomFor, type View } from './satTiles'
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

/** El suelo del 3D: todo el circuito con poco detalle y, a lo largo de la pista, con bastante. El fino se pone alrededor del coche. */
function satelliteTiles(g: Georef, p: LapProfile) {
  const pad = 350
  return {
    far: tilesFor(g, Math.min(...p.x) - pad, Math.max(...p.x) + pad, Math.min(...p.z) - pad, Math.max(...p.z) + pad, 40),
    near: tilesAlong(g, p.x, p.z, 110, 9, 17),
  }
}
const SAT_KEY = 'racelife.replay.sat'
function savedSat(): boolean {
  try {
    return localStorage.getItem(SAT_KEY) !== '0' // puesto de serie: solo se quita si lo quitaste
  } catch {
    return true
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
  const [camOn, setCamOn] = useState(true)
  const [losses, setLosses] = useState(false)
  const [recording, setRecording] = useState(onboardOn())
  const [sat, setSat] = useState(savedSat)
  const [finding, setFinding] = useState<'busy' | string>()
  const [query, setQuery] = useState<string>()
  const circuits = useLive(listCircuits)
  const circuit = circuits?.find((c) => c.id === lap.circuitId)
  const trace = circuit?.traceSource === 'osm' || circuit?.traceSource === 'manual' ? circuit.trace : undefined
  const [fitted, setFitted] = useState(0)
  const [marks, setMarks] = useState(true)
  const [follow, setFollow] = useState(true)
  // los trazados que trae la app para este circuito; `undefined` mientras se leen
  const [bundle, setBundle] = useState<{ name: string; traces: [number, number][][] }>()
  useEffect(() => {
    const name = circuit?.name
    if (name === undefined) return
    let off = false
    void realTraces(name).then((traces) => !off && setBundle({ name, traces }))
    return () => { off = true }
  }, [circuit?.name])
  const known = circuit && bundle?.name === circuit.name ? bundle.traces : undefined
  // primero la variante de la app que mejor casa; si no, el trazado guardado o el sacado del asfalto
  const found = useMemo(() => {
    if (!sat || !known) return undefined
    const best = known.map((line) => ({ line, err: georeference(lap.profile, line, false)?.err })).filter((c) => c.err !== undefined).sort((a, b) => a.err! - b.err!)[0]
    for (const line of [best?.line, trace, savedFit(lap.circuitId)]) {
      const g = line && georeference(lap.profile, line)
      if (g) return { line: line!, g }
    }
    return undefined
  }, [sat, known, trace, lap.id, fitted])
  const rough = found?.g
  // si el trazado guardado es de otra variante (Indy frente a GP), se busca la buena en el asfalto de alrededor, sin preguntar
  // en cuanto están las fotos, la trazada se ajusta al asfalto; hasta entonces, o si no se puede, vale el encaje con el mapa
  const [onPhoto, setOnPhoto] = useState<{ lap: string; g: Georef }>()
  useEffect(() => {
    if (!found || !circuit) return
    let off = false
    void georefOnPhoto(lap.profile, found.line, circuit.id).then((g) => { if (g && !off) setOnPhoto({ lap: lap.id, g }) }, () => undefined)
    return () => { off = true }
  }, [found, circuit?.id, lap.id])
  const base = rough && onPhoto?.lap === lap.id ? onPhoto.g : rough
  const geo = useMemo(() => base && corrected(base, anchorsFor(circuit?.name ?? '')), [base, circuit?.name])
  const misfit = sat && !!known && !!trace && !geo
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
    if (geo) warmUp(geo, shownLap.x, shownLap.z)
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
    if (!sat || trace || !circuit || known?.length !== 0 || tried.has(circuit.id)) return
    tried.add(circuit.id)
    void findTrack()
  }, [sat, trace, circuit?.id, known])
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
  }, [ms, playing, rate, video, camOn])

  const toggle = () => {
    if (!playing && ms >= total) setMs(0)
    setPlaying(!playing)
  }

  const canRecord = onboardAvailable() && !video && !recording
  return (
    <div class="panel rp">
      <div class="rp-top">
        <div class="rp-seg" role="group" aria-label="Vista">
          {(['2D', '3D'] as const).map((v) => <button type="button" key={v} aria-pressed={view === v} onClick={() => setView(v)}>{v}</button>)}
        </div>
        {view === '2D' && refLap && (
          <div class="rp-seg" role="group" aria-label="Qué dice el color de la trazada">
            <button type="button" aria-pressed={!losses} onClick={() => setLosses(false)}>Pedales</button>
            <button type="button" aria-pressed={losses} onClick={() => setLosses(true)}>Pérdidas</button>
          </div>
        )}
        {view === '3D' && (
          <select aria-label="Cámara" value={cam} onChange={(e) => setCam((e.currentTarget as HTMLSelectElement).value as Cam)}>
            {(Object.keys(CAMS) as Cam[]).map((c) => <option value={c}>{CAMS[c]}</option>)}
          </select>
        )}
        <details class="rp-more" onFocusOut={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) e.currentTarget.open = false }}
          onKeyDown={(e) => { if (e.key === 'Escape') e.currentTarget.open = false }}>
          <summary>Opciones</summary>
          <div>
            <label><input type="checkbox" checked={sat} onChange={toggleSat} />Foto de satélite</label>
            {view === '2D' && <>
              <label><input type="checkbox" checked={follow} onChange={() => setFollow(!follow)} />Seguir al coche</label>
              <label><input type="checkbox" checked={marks} onChange={() => setMarks(!marks)} />Puntos de frenada</label>
            </>}
            {video && <label><input type="checkbox" checked={camOn} onChange={() => setCamOn(!camOn)} />Cámara a bordo</label>}
            {canRecord && <button type="button" title="Graba tu pantalla principal mientras conduces, para verla junto a la repetición" onClick={() => { setOnboard(true); setRecording(true) }}>Grabar mis vueltas</button>}
            {recording && !video && onboardAvailable() && <small class="rp-nocam">Grabando vueltas · esta no tiene vídeo</small>}
          </div>
        </details>
      </div>
      {video && camOn && (
        <figure class={`rp-film${big ? ' big' : ''}`}>
          <video ref={film} src={video.url} muted playsInline aria-label="Cámara a bordo de la vuelta" />
          <button type="button" class="rp-big" aria-pressed={big} onClick={() => setBig(!big)}>{big ? 'Reducir' : 'Ampliar'}</button>
        </figure>
      )}
      {sat && !geo && known && (
        <div class="rp-note" role="status">
          {!trace ? 'Me falta el trazado real de este circuito.' : 'Esta vuelta no encaja con el trazado que tengo de este circuito.'}
          {circuit && <input type="text" aria-label="Nombre real del circuito" value={query ?? realName(circuit.name)} onInput={(e) => setQuery(e.currentTarget.value)} />}
          <button type="button" disabled={finding === 'busy' || !circuit} onClick={findTrack}>{finding === 'busy' ? 'Buscando…' : trace ? 'Buscarlo otra vez' : 'Buscarlo en el mapa'}</button>
          {finding && finding !== 'busy' && <small>{finding}</small>}
        </div>
      )}
      <div class="rp-stage">
        {view === '3D' && !broken
          ? <Scene lap={shownLap} refLap={shownRef} geo={geo} state={now} onError={() => setBroken(true)} />
          : <Plan lap={shownLap} refLap={shownRef} geo={geo} ms={ms} marks={marks} losses={losses} follow={follow} onPan={() => setFollow(false)} />}
        {geo && <small class="rp-credit">Imágenes: Esri, Maxar · trazado © OpenStreetMap</small>}
        <div class="rp-hud">
          <b>{Math.round(m.kmh)}<small>km/h</small></b>
          <b class="rp-gear">{m.gear > 0 ? m.gear : m.gear < 0 ? 'R' : 'N'}<small>marcha</small></b>
          <i class="gas"><u style={{ height: `${m.gas * 100}%` }} /></i>
          <i class="brake"><u style={{ height: `${m.brake * 100}%` }} /></i>
          <svg viewBox="-12 -12 24 24" style={{ transform: `rotate(${m.steer * 450}deg)` }} aria-hidden="true"><circle r="10" fill="none" stroke="currentColor" stroke-width="2.5" /><path d="M-10 0H10M0 0V10" stroke="currentColor" stroke-width="2.5" /></svg>
        </div>
      </div>
      <div class="rp-bar">
        <button type="button" onClick={() => { setPlaying(false); setMs(0) }} aria-label="Volver al principio"><Icon name="start" /></button>
        <button type="button" class="primary" onClick={toggle} aria-label={playing ? 'Pausa' : 'Ver vuelta'} title={playing ? 'Pausa' : 'Ver vuelta'}><Icon name={playing ? 'pause' : 'play'} /></button>
        <input type="range" min="0" max={total} step="10" value={ms} aria-label="Momento de la vuelta" onInput={(e) => setMs(Number((e.currentTarget as HTMLInputElement).value))} />
        <span class="rp-time">{fmtLapTime(Math.round(ms))} / {fmtLapTime(total)}</span>
        <select aria-label="Velocidad de la repetición" value={rate} onChange={(e) => setRate(Number((e.currentTarget as HTMLSelectElement).value))}>
          {SPEEDS.map((s) => <option value={s}>{s}×</option>)}
        </select>
      </div>
    </div>
  )
}

const ICONS = {
  start: 'M6 5v14M19 5l-10 7 10 7z', play: 'M8 5l11 7-11 7z', pause: 'M8 5v14M16 5v14',
  in: 'M12 5v14M5 12h14', out: 'M5 12h14', all: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
}
function Icon({ name }: { name: keyof typeof ICONS }) {
  return <svg class="rp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>
}

const PEDAL_COLOR: Record<Pedal, string> = { brake: '#ff453a', gas: '#30d158', coast: '#f5b83d' }
const GAP_COLOR: Record<GapKind, string> = { lose: '#ff453a', gain: '#30d158', even: '#c9ccd4' }
const MARKS = { brake: ['Frenada', '#ff453a'], release: ['Suelta', '#f5b83d'], gas: ['Acelerador', '#30d158'] } as const

const FOLLOW_M = 420 // lado de lo que se ve siguiendo al coche
// píxeles que tapan los mandos: a los lados el zoom, arriba la leyenda, abajo el cuadro de velocidad
const FREE = { side: 46, top: 46, bottom: 82 }

function Plan({ lap, refLap, geo, ms, marks, losses, follow, onPan }: { lap: LapProfile; refLap?: LapProfile; geo?: Georef; ms: number; marks: boolean; losses: boolean; follow: boolean; onPan: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [px, setPx] = useState({ w: 0, h: 0 })
  const [wanted, setSpan] = useState<number>()
  const [pan, setPan] = useState<[number, number]>()
  const [arrived, setArrived] = useState(0)
  const minX = Math.min(...lap.x), maxX = Math.max(...lap.x), minZ = Math.min(...lap.z), maxZ = Math.max(...lap.z)
  // píxeles por metro para que la vuelta entera quepa en el hueco que dejan libre los mandos
  const side = Math.min(px.w, px.h)
  const fit = side ? Math.min(Math.max(1, px.w - FREE.side * 2) / (maxX - minX + 1), Math.max(1, px.h - FREE.top - FREE.bottom) / (maxZ - minZ + 1)) : 0
  const size = fit ? side / fit : Math.max(maxX - minX, maxZ - minZ) * 1.12 + 1
  const span = Math.min(size, Math.max(90, wanted ?? (follow ? FOLLOW_M : size)))
  const gaps = losses && !!refLap
  const runs = useMemo(() => (gaps ? gapRuns(lap.t, refLap!.t, lap.step).map((r) => ({ from: r.from, to: r.to, color: GAP_COLOR[r.kind] })) : pedalRuns(lap).map((r) => ({ from: r.from, to: r.to, color: PEDAL_COLOR[r.pedal] }))), [lap, refLap, gaps])
  const points = useMemo(() => pedalMarks(lap), [lap])
  const theirs = useMemo(() => (refLap ? pedalMarks(refLap).filter((m) => m.kind === 'brake') : []), [refLap])
  const me = momentAt(lap, ms)
  const ghost = refLap && momentAt(refLap, ms)
  const chasing = follow && span < size
  // siguiendo al coche gira el mapa, no él: siempre apunta hacia arriba. La vuelta entera se ve con el norte arriba
  const turn = chasing ? me.heading - Math.PI : 0
  const deg = (turn * 180) / Math.PI
  const [cx, cz] = chasing ? [me.x, me.z] : pan ?? [(minX + maxX) / 2, (minZ + maxZ) / 2 + (side ? ((FREE.bottom - FREE.top) / 2) * (span / side) : 0)]
  const u = span / 100 // una centésima de lo que se ve: los trazos no engordan al acercarse

  useEffect(() => {
    const el = box.current
    if (!el) return
    const watch = new ResizeObserver(() => setPx({ w: el.clientWidth, h: el.clientHeight }))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  useEffect(() => {
    let frame = 0
    const off = onTiles(() => { frame ||= requestAnimationFrame(() => { frame = 0; setArrived((n) => n + 1) }) })
    return () => { off(); cancelAnimationFrame(frame) }
  }, [])
  useLayoutEffect(() => {
    const c = canvas.current
    const ctx = c?.getContext('2d')
    if (!c || !ctx || !px.w || !px.h) return
    const dpr = Math.min(2, devicePixelRatio || 1)
    if (c.width !== Math.round(px.w * dpr) || c.height !== Math.round(px.h * dpr)) {
      c.width = Math.round(px.w * dpr)
      c.height = Math.round(px.h * dpr)
    }
    if (geo) drawSatellite(ctx, geo, { cx, cz, span, turn } satisfies View, px.w, px.h, dpr)
    else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height) } // sin el giro anterior, para borrarlo todo
  }, [geo, cx, cz, span, turn, px.w, px.h, arrived])
  // lo que viene por delante, pedido antes de que el coche llegue
  const second = Math.floor(ms / 1000)
  useEffect(() => {
    if (!geo || !follow || !px.w) return
    const scale = Math.min(px.w, px.h) / span
    const halfW = Math.hypot(px.w, px.h) / 2 / scale, halfH = halfW // girando, cualquier lado puede quedar delante
    const zoom = zoomFor(geo.lat0, scale * Math.min(2, devicePixelRatio || 1))
    preload([2500, 5000, 8000].flatMap((ahead) => {
      const at = momentAt(lap, ms + ahead)
      return tilesFor(geo, at.x - halfW, at.x + halfW, at.z - halfH, at.z + halfH, 400, zoom).map((t) => t.url)
    }))
  }, [geo, second, span, follow, px.w, px.h])

  const zoomBy = (k: number) => setSpan(Math.min(size, Math.max(90, span * k)))
  const pts = (p: LapProfile, from = 0, to = p.x.length - 1) => {
    let d = ''
    for (let k = from; k <= to; k++) d += `${p.x[k]},${p.z[k]} `
    return d
  }
  const drag = (e: PointerEvent) => {
    if (!e.buttons || !box.current) return
    const k = span / Math.min(px.w || 1, px.h || 1)
    if (follow) onPan()
    setPan([cx - e.movementX * k, cz - e.movementY * k])
  }
  const line = { fill: 'none', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' } as const
  return (
    <>
      <div ref={box} class="rp-map" onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={drag}
        onWheel={(e) => { e.preventDefault(); zoomBy(e.deltaY < 0 ? 1 / 1.25 : 1.25) }}>
        <canvas ref={canvas} aria-hidden="true" />
        <svg class="rp-plan" viewBox={`${cx - span / 2} ${cz - span / 2} ${span} ${span}`} role="img" aria-label="Trazada de la vuelta vista desde arriba, coloreada según freno y acelerador">
          <g transform={`rotate(${deg} ${cx} ${cz})`}>
          {!geo && <polyline {...line} points={pts(lap)} stroke="#22262e" stroke-width={Math.max(14, u * 3)} />}
          {refLap && <polyline {...line} points={pts(refLap)} stroke="rgba(255,255,255,.7)" stroke-width={u * 0.35} stroke-dasharray={`${u * 1.2} ${u}`} />}
          <polyline {...line} points={pts(lap)} stroke="rgba(0,0,0,.6)" stroke-width={u * 1.7} />
          {runs.map((run) => <polyline key={run.from} {...line} points={pts(lap, run.from, run.to)} stroke={run.color} stroke-width={u * 0.9} />)}
          {marks && refLap && span < 1800 && theirs.map((mark) => ( // dónde frena la referencia: aro vacío
            <circle key={`ref${mark.i}`} cx={refLap.x[mark.i]} cy={refLap.z[mark.i]} r={u * 1.5} fill="none" stroke="#fff" stroke-width={u * 0.45} stroke-dasharray={`${u} ${u * 0.6}`}><title>Aquí frena la referencia</title></circle>
          ))}
          {marks && points.filter((mark) => span < 1800 || mark.kind === 'brake').map((mark) => ( // de lejos, solo las frenadas: si no, se amontonan
            <g key={mark.kind + mark.i} transform={`translate(${lap.x[mark.i]} ${lap.z[mark.i]})`}>
              <circle r={u * (span < 1800 ? 1.1 : 0.7)} fill={MARKS[mark.kind][1]} stroke="#fff" stroke-width={u * 0.35}><title>{MARKS[mark.kind][0]}</title></circle>
              {mark.kind === 'brake' && span < 900 && <text class="rp-speed" transform={`rotate(${-deg})`} y={-u * 2.2} font-size={u * 2.8} stroke-width={u * 0.7}>{Math.round(lap.speed[mark.i])}</text>}
            </g>
          ))}
          {ghost && <circle cx={ghost.x} cy={ghost.z} r={u * 1.1} fill="#fff" opacity=".65" />}
          <path transform={`translate(${me.x} ${me.z}) rotate(${(-me.heading * 180) / Math.PI}) scale(${u})`} d="M0 3L2.1-2.2L0-1L-2.1-2.2Z" fill="var(--lime, #c6f22e)" stroke="#000" stroke-width=".45" stroke-linejoin="round" />
          </g>
        </svg>
      </div>
      <div class="rp-zoom">
        <button type="button" aria-label="Acercar" onClick={() => zoomBy(1 / 1.6)}><Icon name="in" /></button>
        <button type="button" aria-label="Alejar" onClick={() => zoomBy(1.6)}><Icon name="out" /></button>
        <button type="button" aria-label="Ver la vuelta entera" onClick={() => { setSpan(Infinity); setPan(undefined) }}><Icon name="all" /></button>
      </div>
      <div class="rp-legend">
        {gaps
          ? <><span><i style={{ background: GAP_COLOR.lose }} />Pierdes</span><span><i style={{ background: GAP_COLOR.gain }} />Ganas</span><span><i style={{ background: GAP_COLOR.even }} />Igual</span></>
          : <><span><i style={{ background: PEDAL_COLOR.gas }} />Gas</span><span><i style={{ background: PEDAL_COLOR.brake }} />Freno</span><span><i style={{ background: PEDAL_COLOR.coast }} />Sin pedales</span></>}
        {refLap && <span><i class="ref" />Referencia</span>}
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
      // cielo de atardecer que acompaña a la cámara; la niebla usa el color del horizonte y el suelo se funde con él
      const HORIZON = '#9fb4c9'
      scene.background = new T.Color(HORIZON)
      scene.fog = new T.Fog(HORIZON, 250, 1500)
      const dome = new T.SphereGeometry(4000, 32, 16)
      const zenith = new T.Color('#1d3f6e'), low = new T.Color(HORIZON), mix = new T.Color()
      const sky: number[] = []
      for (let i = 0; i < dome.attributes.position.count; i++) {
        mix.copy(low).lerp(zenith, Math.min(1, Math.max(0, dome.attributes.position.getY(i) / 1800)))
        sky.push(mix.r, mix.g, mix.b)
      }
      dome.setAttribute('color', new T.Float32BufferAttribute(sky, 3))
      const heaven = new T.Mesh(dome, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false }))
      scene.add(heaven)
      const camera = new T.PerspectiveCamera(55, 1, 0.5, 6000)
      scene.add(new T.HemisphereLight('#dfe6f0', '#14161a', 2.2))
      const sun = new T.DirectionalLight('#ffffff', 1.6)
      sun.position.set(200, 400, 100)
      scene.add(sun)

      // una cinta a lo largo de la trazada: sirve para el asfalto y para las líneas pintadas
      const ribbon = (p: LapProfile, from: number, to: number, y: number, color: string | ((i: number) => string)) => {
        const pos: number[] = [], idx: number[] = [], col: number[] = [], c = new T.Color()
        const last = p.x.length - 1
        for (let i = 0; i <= last; i++) {
          const a = Math.max(0, i - 1), b = Math.min(last, i + 1)
          const dx = p.x[b] - p.x[a], dz = p.z[b] - p.z[a], n = Math.hypot(dx, dz) || 1
          c.set(typeof color === 'string' ? color : color(i))
          for (const o of [from, to]) {
            pos.push(p.x[i] - (dz / n) * o, y, p.z[i] + (dx / n) * o)
            col.push(c.r, c.g, c.b)
          }
          if (i < last) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2)
        }
        const g = new T.BufferGeometry()
        g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
        g.setAttribute('color', new T.Float32BufferAttribute(col, 3))
        g.setIndex(idx)
        g.computeVertexNormals()
        scene.add(new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })))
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
        const all = [...sat.far.map((t) => ({ t, y: -0.6 })), ...sat.near.map((t) => ({ t, y: -0.05 }))]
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
      // el detalle fino se va poniendo alrededor del coche y se quita lo que queda atrás: cargar la pista entera pesaba demasiado
      const sharp = new Map<string, InstanceType<typeof T.Mesh>>()
      const around = (x: number, z: number, r: number) => (geo ? tilesFor(geo, x - r, x + r, z - r, z + r, 30, 19) : [])
      const sharpen = (ms: number) => {
        const at = momentAt(lap, ms), fx = Math.sin(at.heading), fz = Math.cos(at.heading)
        const wanted: string[] = []
        for (const t of [...around(at.x + fx * 40, at.z + fz * 40, 80), ...around(at.x + fx * 180, at.z + fz * 180, 70)]) {
          if (sharp.has(t.url)) continue
          const img = photo(t.url)
          if (!img) { wanted.push(t.url); continue }
          const tex = new T.Texture(img)
          tex.colorSpace = T.SRGBColorSpace
          tex.anisotropy = renderer.capabilities.getMaxAnisotropy()
          tex.needsUpdate = true
          const ground = new T.Mesh(new T.PlaneGeometry(t.w, t.h), new T.MeshBasicMaterial({ map: tex }))
          ground.rotation.x = -Math.PI / 2
          ground.position.set(t.x + t.w / 2, -0.03, t.z + t.h / 2)
          scene.add(ground)
          sharp.set(t.url, ground)
        }
        for (const later of [3000, 6000, 10000]) {
          const next = momentAt(lap, ms + later)
          wanted.push(...around(next.x, next.z, 80).map((t) => t.url))
        }
        preload(wanted, true)
        while (sharp.size > 110) {
          const [url, old] = sharp.entries().next().value!
          const mat = old.material as InstanceType<typeof T.MeshBasicMaterial>
          sharp.delete(url)
          scene.remove(old)
          old.geometry.dispose()
          mat.map?.dispose()
          mat.dispose()
        }
      }
      let tick = 0

      if (refLap) ribbon(refLap, -0.15, 0.15, 0.03, '#ffffff')
      ribbon(lap, -0.35, 0.35, 0.04, (i) => PEDAL_COLOR[pedalAt(lap, i)])

      // un coche sencillo de resistencia: carrocería, cabina, alerón y ruedas. El morro mira a +z
      const car = (color: string, opacity: number) => {
        const g = new T.Group()
        const paint = (c: string) => new T.MeshStandardMaterial({ color: c, roughness: 0.35, metalness: 0.2, opacity, transparent: opacity < 1 })
        const body = paint(color), dark = paint('#12141a')
        const box = (w: number, h: number, d: number, y: number, z: number, m = body) => g.add(new T.Mesh(new T.BoxGeometry(w, h, d).translate(0, y, z), m))
        box(1.9, 0.42, 4.5, 0.55, 0)
        box(1.3, 0.38, 1.7, 0.95, -0.25, dark)
        box(1.9, 0.08, 0.45, 1.2, -2.1)
        box(0.08, 0.4, 0.3, 0.95, -2.1, dark)
        for (const [x, z] of [[-0.95, 1.45], [0.95, 1.45], [-0.95, -1.45], [0.95, -1.45]]) {
          g.add(new T.Mesh(new T.CylinderGeometry(0.36, 0.36, 0.34, 18).rotateZ(Math.PI / 2).translate(x, 0.36, z), dark))
        }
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
        if (cam !== 'top' && tick++ % 6 === 0) sharpen(ms)
        me.rotation.y = at.heading
        if (ghost && refLap) {
          const r = momentAt(refLap, ms)
          ghost.position.set(r.x, 0, r.z)
          ghost.rotation.y = r.heading
        }
        // la cámara sigue el giro con algo de retraso, por el camino corto
        heading = heading === undefined ? at.heading : heading + Math.atan2(Math.sin(at.heading - heading), Math.cos(at.heading - heading)) * 0.12
        const fx = Math.sin(heading), fz = Math.cos(heading)
        scene.fog = cam === 'top' ? null : scene.fog ?? new T.Fog(HORIZON, 250, 1500)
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
        heaven.position.copy(camera.position)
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
