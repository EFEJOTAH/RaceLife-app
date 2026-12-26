import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { gapRuns, type GapKind } from '../../analysis/gapRuns'
import { tilesFor, type Georef } from '../../analysis/georef'
import { pedalMarks, pedalRuns } from '../../analysis/pedalMarks'
import type { LapProfile } from '../../analysis/profile'
import { momentAt } from '../../analysis/replay'
import { createTouches } from '../../lib/touches'
import { Icon, PEDAL_COLOR } from './replayParts'
import { drawSatellite, onTiles, preload, zoomFor } from './satTiles'

const GAP_COLOR: Record<GapKind, string> = { lose: '#ffd60a', gain: '#2ee06a', even: '#c9ccd4' }
const MARKS = { brake: ['Frenada', '#ff453a'], release: ['Suelta', '#f5b83d'], gas: ['Acelerador', '#30d158'] } as const

const points = (p: LapProfile, from = 0, to = p.x.length - 1) => {
  let d = ''
  for (let k = from; k <= to; k++) d += `${p.x[k]},${p.z[k]} `
  return d
}

const FOLLOW_M = 420 // lado de lo que se ve siguiendo al coche
// píxeles que tapan los mandos: a los lados el zoom, arriba la leyenda, abajo el cuadro de velocidad
const FREE = { side: 46, top: 46, bottom: 82 }

/** La trazada desde arriba, sobre el satélite si lo hay: se arrastra, se acerca y puede seguir al coche. */
export function ReplayMap({ lap, refLap, geo, ms, marks, losses, follow, onPan }: { lap: LapProfile; refLap?: LapProfile; geo?: Georef; ms: number; marks: boolean; losses: boolean; follow: boolean; onPan: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [px, setPx] = useState({ w: 0, h: 0 })
  const [wanted, setSpan] = useState<number>()
  const [pan, setPan] = useState<[number, number]>()
  const [arrived, setArrived] = useState(0)
  const [touches] = useState(createTouches)
  const [minX, maxX, minZ, maxZ] = useMemo(() => [Math.min(...lap.x), Math.max(...lap.x), Math.min(...lap.z), Math.max(...lap.z)], [lap])
  // píxeles por metro para que la vuelta entera quepa en el hueco que dejan libre los mandos
  const side = Math.min(px.w, px.h)
  const fit = side ? Math.min(Math.max(1, px.w - FREE.side * 2) / (maxX - minX + 1), Math.max(1, px.h - FREE.top - FREE.bottom) / (maxZ - minZ + 1)) : 0
  const size = fit ? side / fit : Math.max(maxX - minX, maxZ - minZ) * 1.12 + 1
  const span = Math.min(size, Math.max(90, wanted ?? (follow ? FOLLOW_M : size)))
  const gaps = losses && !!refLap
  // las líneas se escriben una sola vez: con miles de puntos, rehacerlas en cada fotograma frena la reproducción
  const whole = useMemo(() => points(lap), [lap])
  const wholeRef = useMemo(() => refLap && points(refLap), [refLap])
  const runs = useMemo(() => (gaps
    ? gapRuns(lap.t, refLap!.t, lap.step).map((r) => ({ from: r.from, line: points(lap, r.from, r.to), color: GAP_COLOR[r.kind] }))
    : pedalRuns(lap).map((r) => ({ from: r.from, line: points(lap, r.from, r.to), color: PEDAL_COLOR[r.pedal] }))), [lap, refLap, gaps])
  const mine = useMemo(() => pedalMarks(lap), [lap])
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
    // con dos dedos se acerca el mapa: que el móvil no aproveche para bajar la página
    const pinch = (e: TouchEvent) => { if (e.touches.length > 1) e.preventDefault() }
    el.addEventListener('touchmove', pinch, { passive: false })
    return () => { watch.disconnect(); el.removeEventListener('touchmove', pinch) }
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
    if (geo) drawSatellite(ctx, geo, { cx, cz, span, turn }, px.w, px.h, dpr)
    else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height) } // sin el giro anterior, para borrarlo todo
  }, [geo, cx, cz, span, turn, px.w, px.h, arrived])
  // lo que viene por delante, pedido antes de que el coche llegue
  const second = Math.floor(ms / 1000)
  useEffect(() => {
    if (!geo || !follow || !px.w || !px.h) return
    const scale = Math.min(px.w, px.h) / span
    const halfW = Math.hypot(px.w, px.h) / 2 / scale, halfH = halfW // girando, cualquier lado puede quedar delante
    const zoom = zoomFor(geo.lat0, scale * Math.min(2, devicePixelRatio || 1))
    preload([2500, 5000, 8000].flatMap((ahead) => {
      const at = momentAt(lap, ms + ahead)
      return tilesFor(geo, at.x - halfW, at.x + halfW, at.z - halfH, at.z + halfH, 400, zoom).map((t) => t.url)
    }))
  }, [geo, second, span, follow, px.w, px.h])

  const zoomBy = (k: number) => setSpan(Math.min(size, Math.max(90, span * k)))
  // siguiendo al coche o con la vuelta entera a la vista no hay nada que arrastrar: un dedo baja la página en vez de quedarse atrapado
  const atRest = chasing || (span >= size && !pan)
  const drag = (e: PointerEvent) => {
    const m = touches.move(e)
    if (!m || !box.current || (atRest && e.pointerType === 'touch' && touches.fingers() < 2)) return
    const k = span / Math.min(px.w || 1, px.h || 1)
    const next = Math.min(size, Math.max(90, span / m.scale))
    if (chasing && touches.fingers() > 1) return setSpan(next) // siguiendo al coche, el centro es él
    if (follow) onPan()
    // el punto que hay entre los dedos se queda entre ellos
    const r = box.current.getBoundingClientRect(), k2 = next / Math.min(px.w || 1, px.h || 1)
    const [ox, oy] = [m.x - r.left - px.w / 2, m.y - r.top - px.h / 2]
    setPan([cx + (ox - m.dx) * k - ox * k2, cz + (oy - m.dy) * k - oy * k2])
    if (m.scale !== 1) setSpan(next)
  }
  const line = { fill: 'none', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' } as const
  return (
    <>
      <div ref={box} class={`rp-map${atRest ? ' rest' : ''}`} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); touches.down(e) }} onPointerMove={drag} onPointerUp={touches.up} onPointerCancel={touches.up}
        onWheel={(e) => { e.preventDefault(); zoomBy(e.deltaY < 0 ? 1 / 1.25 : 1.25) }}>
        <canvas ref={canvas} aria-hidden="true" />
        <svg class="rp-plan" viewBox={`${cx - span / 2} ${cz - span / 2} ${span} ${span}`} role="img" aria-label="Trazada de la vuelta vista desde arriba, coloreada según freno y acelerador">
          <g transform={`rotate(${deg} ${cx} ${cz})`}>
          {!geo && <polyline {...line} points={whole} stroke="#22262e" stroke-width={Math.max(14, u * 3)} />}
          {refLap && <polyline {...line} points={wholeRef} stroke="rgba(255,255,255,.7)" stroke-width={u * 0.35} stroke-dasharray={`${u * 1.2} ${u}`} />}
          <polyline {...line} points={whole} stroke="rgba(0,0,0,.6)" stroke-width={u * 1.7} />
          {runs.map((run) => <polyline key={run.from} {...line} points={run.line} stroke={run.color} stroke-width={u * 0.9} />)}
          {marks && refLap && span < 1800 && theirs.map((mark) => ( // dónde frena la referencia: aro vacío
            <circle key={`ref${mark.i}`} cx={refLap.x[mark.i]} cy={refLap.z[mark.i]} r={u * 1.5} fill="none" stroke="#fff" stroke-width={u * 0.45} stroke-dasharray={`${u} ${u * 0.6}`}><title>Aquí frena la referencia</title></circle>
          ))}
          {marks && mine.filter((mark) => span < 1800 || mark.kind === 'brake').map((mark) => ( // de lejos, solo las frenadas: si no, se amontonan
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
