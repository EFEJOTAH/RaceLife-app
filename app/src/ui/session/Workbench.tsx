import type { ComponentChildren } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { CornerInsight } from '../../analysis/corners'
import { gForces, rangeStats } from '../../analysis/channels'
import { fmtLapTime } from '../../domain/lapTime'
import type { LapTrace } from '../../domain/types'

interface Channel {
  key: string
  label: string
  unit: string
  digits: number
  values: number[]
  ref?: number[]
}

const num = (v: number | undefined, d: number) => (v === undefined ? '—' : v.toFixed(d).replace('.', ','))
/** Diferencia de tiempo con signo: + pierdes, − ganas. */
export const secs = (ms: number) => `${ms > 0 ? '+' : ms < 0 ? '−' : ''}${(Math.abs(ms) / 1000).toFixed(2).replace('.', ',')} s`
/** gain / lose / even según lo que se gana o pierde (en ms). */
export const tone = (ms: number, margin = 30) => (ms > margin ? 'lose' : ms < -margin ? 'gain' : 'even')

/** Giro total del volante, de tope a tope; el juego da el volante de −1 a 1 (medio giro a cada lado). */
const LOCK_KEY = 'petrolapp-steer-lock'
function savedLock(): number {
  try {
    const v = Number(localStorage.getItem(LOCK_KEY))
    return v >= 90 && v <= 2520 ? v : 900
  } catch {
    return 900
  }
}

function channelsOf(lap: LapTrace, ref: LapTrace | undefined, lock: number): Channel[] {
  const L = lap.profile
  const R = ref?.profile
  const g = gForces(L)
  const rg = R && gForces(R)
  const pct = (a: number[]) => a.map((v) => v * 100)
  const list: (Channel | false)[] = [
    { key: 'speed', label: 'Velocidad', unit: 'km/h', digits: 0, values: L.speed, ref: R?.speed },
    !!R && { key: 'delta', label: 'Diferencia', unit: 's', digits: 2, values: L.t.slice(0, R.t.length).map((t, i) => (t - R.t[i]) / 1000) },
    !!L.rpm && { key: 'rpm', label: 'RPM', unit: 'rpm', digits: 0, values: L.rpm, ref: R?.rpm },
    { key: 'gas', label: 'Acelerador', unit: '%', digits: 0, values: pct(L.gas), ref: R && pct(R.gas) },
    { key: 'brake', label: 'Freno', unit: '%', digits: 0, values: pct(L.brake), ref: R && pct(R.brake) },
    { key: 'gear', label: 'Marcha', unit: '', digits: 0, values: L.gear, ref: R?.gear },
    { key: 'steer', label: 'Volante', unit: '°', digits: 0, values: L.steer.map((v) => v * lock / 2), ref: R?.steer.map((v) => v * lock / 2) },
    { key: 'glat', label: 'G lateral', unit: 'g', digits: 2, values: g.lat, ref: rg?.lat },
    { key: 'glon', label: 'G longitudinal', unit: 'g', digits: 2, values: g.lon, ref: rg?.lon },
  ]
  const found = list.filter((c): c is Channel => !!c)
  if (!L.origin) return found
  // vuelta del Crono GPS: no hay pedales, marcha ni volante, y el freno se deduce de la deceleración
  return found.filter((c) => !['gas', 'gear', 'steer'].includes(c.key)).map((c) => (c.key === 'brake' ? { ...c, label: 'Freno (estimado)' } : c))
}

/** Separación «redonda» entre marcas del eje para que salgan unas 5 en el tramo visible. */
function tickStep(spanM: number): number {
  return [25, 50, 100, 200, 250, 500, 1000, 2000].find((s) => spanM / s <= 6) ?? 5000
}

/**
 * Mesa de datos al estilo RaceStudio: barra de curvas (dónde ganas y pierdes), canales apilados con cursor común,
 * zoom arrastrando o tocando una curva, mapa de la trazada y diagrama G-G. `side` va en la columna derecha, bajo el mapa.
 */
export function Workbench({ lap, refLap, corners = [], selected, onSelect, side }: {
  lap: LapTrace
  refLap?: LapTrace
  corners?: CornerInsight[]
  selected?: number
  onSelect?: (n?: number) => void
  side?: ComponentChildren
}) {
  const [lock, setLock] = useState(savedLock)
  const channels = useMemo(() => channelsOf(lap, refLap, lock), [lap, refLap, lock])
  const step = lap.profile.step
  const last = lap.profile.speed.length - 1
  const idx = (m: number) => Math.max(0, Math.min(last, Math.round(m / step)))
  const [cursor, setCursor] = useState(0)
  const [range, setRange] = useState<[number, number]>([0, last])
  const [drag, setDrag] = useState<number>()
  const [hidden, setHidden] = useState<string[]>(['steer', 'glat', 'glon'])
  const [from, to] = range
  const at = Math.min(Math.max(cursor, from), to)
  const zoomed = from !== 0 || to !== last

  // al elegir una curva, la mesa se acerca a ella (con 60 m de margen) y el cursor va al vértice
  useEffect(() => {
    const c = corners.find((k) => k.n === selected)
    if (!c) return
    setRange([idx(c.startM - 60), idx(c.endM + 60)])
    setCursor(idx(c.apexM))
  }, [selected])

  // estirar de lado: la tira de la derecha alarga las gráficas (sin mover el principio) y la barra de abajo recorre la vuelta
  const strips = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const stretch = useRef<{ x: number; from: number; span: number; w: number } | undefined>(undefined)
  const grip = {
    onPointerDown: (e: PointerEvent) => {
      ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
      stretch.current = { x: e.clientX, from, span: to - from, w: strips.current?.getBoundingClientRect().width ?? 1 }
    },
    onPointerMove: (e: PointerEvent) => {
      const g = stretch.current
      if (!g) return
      const span = Math.min(last, Math.max(20, Math.round((g.span * g.w) / Math.max(40, g.w + e.clientX - g.x))))
      const start = Math.min(g.from, last - span)
      setRange([start, start + span])
    },
    onPointerUp: () => (stretch.current = undefined),
    onPointerCancel: () => (stretch.current = undefined),
  }
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollLeft = (from / last) * el.scrollWidth
  }, [from, to])
  const onScroll = (e: Event) => {
    const el = e.currentTarget as HTMLDivElement
    const start = Math.max(0, Math.min(last - (to - from), Math.round((el.scrollLeft / el.scrollWidth) * last)))
    if (start !== from) setRange([start, start + to - from])
  }

  const whole = () => {
    setRange([0, last])
    onSelect?.(undefined)
  }

  // estirar en horizontal: acerca o aleja alrededor de un punto sin salirse de la vuelta
  const zoomAt = (center: number, factor: number) =>
    setRange(([a, b]) => {
      const span = Math.min(last, Math.max(20, Math.round((b - a) * factor)))
      const start = Math.max(0, Math.min(last - span, Math.round(center - ((center - a) * span) / Math.max(1, b - a))))
      return [start, start + span]
    })
  const pan = (d: number) =>
    setRange(([a, b]) => {
      const start = Math.max(0, Math.min(last - (b - a), a + d))
      return [start, start + b - a]
    })

  const indexAt = (e: MouseEvent) => {
    const box = (e.currentTarget as Element).getBoundingClientRect()
    return Math.round(from + Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * (to - from))
  }
  const pointer = {
    onPointerDown: (e: MouseEvent) => {
      ;(e.currentTarget as Element).setPointerCapture((e as PointerEvent).pointerId)
      const i = indexAt(e)
      setDrag(i)
      setCursor(i)
    },
    onPointerMove: (e: MouseEvent) => setCursor(indexAt(e)),
    onPointerUp: (e: MouseEvent) => {
      const i = indexAt(e)
      if (drag !== undefined && Math.abs(i - drag) >= 8) setRange([Math.min(i, drag), Math.max(i, drag)])
      setDrag(undefined)
    },
    onPointerCancel: () => setDrag(undefined),
    // Ctrl + rueda (o pellizcar en el panel táctil) acerca y aleja; Mayús + rueda o deslizar de lado mueve la zona
    onWheel: (e: MouseEvent) => {
      const w = e as WheelEvent
      const sideways = w.shiftKey ? w.deltaY : Math.abs(w.deltaX) > Math.abs(w.deltaY) ? w.deltaX : 0
      if (w.ctrlKey) {
        w.preventDefault()
        zoomAt(indexAt(w), w.deltaY > 0 ? 1.25 : 0.8)
      } else if (sideways && zoomed) {
        w.preventDefault()
        pan(Math.round((sideways / (w.currentTarget as Element).getBoundingClientRect().width) * (to - from)))
      }
    },
  }

  const R = refLap?.profile
  const tL = lap.profile.t[at] ?? 0
  const tR = R?.t[at]
  const pct = (i: number) => `${((i - from) / Math.max(1, to - from)) * 100}%`
  const apexes = corners.map((c) => ({ n: c.n, i: idx(c.apexM) })).filter((a) => a.i >= from && a.i <= to)
  const tick = tickStep((to - from) * step)
  const ticks: number[] = []
  for (let m = Math.ceil((from * step) / tick) * tick; m <= to * step; m += tick) ticks.push(m)

  return (
    <div class="wb">
      {corners.length > 0 && <CornerBar corners={corners} total={last * step} from={from * step} to={to * step} selected={selected} onSelect={onSelect} />}

      <div class="wb-bar panel">
        <div class="wb-pos" aria-live="polite">
          <div><span>Punto</span><b>{Math.round(at * step)} m</b></div>
          <div><span>Tu tiempo</span><b>{fmtLapTime(Math.max(0, tL))}</b></div>
          {tR !== undefined && <div><span>Referencia</span><b class="t-purple">{fmtLapTime(Math.max(0, tR))}</b></div>}
          {tR !== undefined && <div><span>Diferencia</span><b class={`wb-${tone(tL - tR, 5)}`}>{secs(tL - tR)}</b></div>}
        </div>
        <div class="wb-chips" role="group" aria-label="Canales a la vista">
          {channels.map((c) => (
            <button type="button" class={hidden.includes(c.key) ? '' : 'on'} aria-pressed={!hidden.includes(c.key)} onClick={() => setHidden((h) => (h.includes(c.key) ? h.filter((k) => k !== c.key) : [...h, c.key]))}>{c.label}</button>
          ))}
        </div>
        {!hidden.includes('steer') && channels.some((c) => c.key === 'steer') && (
          <label class="wb-lock">Giro del volante
            <input type="number" inputMode="numeric" min={90} max={2520} step={10} value={lock} onChange={(e) => {
              const v = Number((e.currentTarget as HTMLInputElement).value)
              if (v < 90 || v > 2520) return
              setLock(v)
              try { localStorage.setItem(LOCK_KEY, String(v)) } catch { /* sin almacenamiento: vale para esta vez */ }
            }} />°
          </label>
        )}
        <div class="wb-zoom" role="group" aria-label="Estirar las gráficas">
          <button type="button" aria-label="Alejar" disabled={!zoomed} onClick={() => zoomAt(at, 1.6)}>−</button>
          <button type="button" aria-label="Acercar" onClick={() => zoomAt(at, 0.6)}>+</button>
        </div>
        {zoomed && <button type="button" class="primary wb-whole" onClick={whole}>Ver vuelta entera</button>}
        <input class="wb-slider" type="range" min={from} max={to} value={at} aria-label="Cursor en la vuelta" onInput={(e) => setCursor(Number((e.currentTarget as HTMLInputElement).value))} />
      </div>

      <div class="wb-grid">
        <div class="wb-strips" ref={strips}>
          <div class="wb-stretch" role="separator" aria-orientation="vertical" aria-label="Estirar las gráficas a lo ancho" title="Arrastra a la derecha para estirar las gráficas, a la izquierda para encogerlas" {...grip}><span>⇔</span></div>
          {R && (
            <p class="wb-legend">
              <span><i class="wb-sw" /> Tu vuelta</span>
              <span><i class="wb-sw ref" /> Referencia</span>
              <span><i class="wb-sw lose" /> pierdes</span>
              <span><i class="wb-sw gain" /> ganas</span>
            </p>
          )}
          {apexes.length > 0 && (
            <div class="wb-marks" aria-hidden="true">
              <div>{apexes.map((a) => <span style={{ left: pct(a.i) }}>{a.n}</span>)}</div>
            </div>
          )}
          {channels.filter((c) => !hidden.includes(c.key)).map((c) => <Strip key={c.key} c={c} from={from} to={to} at={at} drag={drag} apexes={apexes.map((a) => a.i)} pointer={pointer} />)}
          {zoomed && (
            <div class="wb-scroll" ref={scroller} onScroll={onScroll} aria-label="Moverse por la vuelta">
              <div style={{ width: `${(last / Math.max(1, to - from)) * 100}%` }} />
            </div>
          )}
          <div class="wb-axis" aria-hidden="true">
            <div>{ticks.map((m) => <span style={{ left: pct(m / step) }}>{m} m</span>)}</div>
          </div>
          <p class="muted wb-help">Pasa el ratón por las gráficas para mover el cursor. Para estirarlas a lo ancho, tira de la barra ⇔ de la derecha (o usa + y −, o Ctrl + rueda) y muévete con la barra de abajo. Para hacerlas más altas, tira de la esquina de abajo a la derecha de cada una.</p>
        </div>
        <aside class="wb-side">
          <TrackMap lap={lap} refLap={refLap} corners={corners} from={from} to={to} at={at} selected={selected} onSelect={onSelect} />
          {side}
          {!hidden.includes('glat') || !hidden.includes('glon') ? <GG channels={channels} from={from} to={to} at={at} /> : null}
        </aside>
      </div>
    </div>
  )
}

/** Toda la vuelta en una tira: cada curva es un bloque (rojo si pierdes, verde si ganas) que se toca para verla de cerca. */
function CornerBar({ corners, total, from, to, selected, onSelect }: { corners: CornerInsight[]; total: number; from: number; to: number; selected?: number; onSelect?: (n?: number) => void }) {
  const pc = (m: number) => `${(Math.max(0, Math.min(total, m)) / total) * 100}%`
  const worst = Math.max(150, ...corners.map((c) => Math.abs(c.lossMs)))
  return (
    <div class="wb-cbar panel">
      <h2>Curva a curva <small>toca una para verla de cerca</small></h2>
      <div class="wb-cbar-track" role="group" aria-label="Curvas de la vuelta">
        {(from > 0 || to < total) && <div class="wb-cbar-win" style={{ left: pc(from), width: `calc(${pc(to)} - ${pc(from)})` }} />}
        {corners.map((c) => (
          <button
            type="button"
            class={`wb-cseg ${tone(c.lossMs)}${c.n === selected ? ' on' : ''}`}
            style={{ left: pc(c.startM), width: `calc(${pc(c.endM)} - ${pc(c.startM)})`, '--a': Math.min(1, Math.abs(c.lossMs) / worst).toFixed(2) }}
            aria-pressed={c.n === selected}
            aria-label={`Curva ${c.n}, a ${Math.round(c.apexM)} m: ${secs(c.lossMs)}`}
            onClick={() => onSelect?.(c.n === selected ? undefined : c.n)}
          >
            <b>{c.n}</b>
            <small>{secs(c.lossMs)}</small>
          </button>
        ))}
      </div>
    </div>
  )
}

function Strip({ c, from, to, at, drag, apexes, pointer }: { c: Channel; from: number; to: number; at: number; drag?: number; apexes: number[]; pointer: Record<string, (e: MouseEvent) => void> }) {
  const [lo, hi] = useMemo(() => {
    const all = c.ref ? c.values.concat(c.ref) : c.values
    const min = Math.min(...all)
    const max = Math.max(...all)
    return max > min ? [min, max] : [min - 1, max + 1]
  }, [c])
  const y = (v: number) => 96 - ((v - lo) / (hi - lo)) * 92
  const line = (a: number[]) => a.map((v, i) => `${i},${y(v).toFixed(1)}`).join(' ')
  const points = useMemo(() => line(c.values), [c])
  const refPoints = useMemo(() => c.ref && line(c.ref), [c])
  const s = rangeStats(c.values, from, to)
  const v = c.values[at]
  const r = c.ref?.[at]
  const diff = v !== undefined && r !== undefined && c.key !== 'gear' ? v - r : undefined
  return (
    <figure class={`wb-strip wb-${c.key}`}>
      <figcaption>
        <span>{c.label}</span>
        <b>{c.key === 'delta' && v !== undefined ? secs(v * 1000) : num(v, c.digits)}<small> {c.key === 'delta' ? '' : c.unit}</small></b>
        {r !== undefined && <em title="Referencia">ref {num(r, c.digits)}</em>}
        {diff !== undefined && Math.abs(diff) >= 10 ** -c.digits && <strong>{diff > 0 ? '+' : '−'}{num(Math.abs(diff), c.digits)}</strong>}
        <i>{c.key === 'delta' ? 'por encima de 0 pierdes, por debajo ganas' : `mín ${num(s.min, c.digits)} · máx ${num(s.max, c.digits)} · media ${num(s.avg, c.digits)}`}</i>
      </figcaption>
      <svg viewBox={`${from} 0 ${Math.max(1, to - from)} 100`} preserveAspectRatio="none" aria-hidden="true" {...pointer}>
        {c.key === 'delta' && lo < 0 && <rect class="wb-gainzone" x={from} width={to - from} y={y(0)} height={100 - y(0)} />}
        {lo < 0 && hi > 0 && <line class="wb-zero" x1={from} x2={to} y1={y(0)} y2={y(0)} />}
        {apexes.map((i) => <line class="wb-apex" x1={i} x2={i} y1="0" y2="100" />)}
        {drag !== undefined && <rect class="wb-sel" x={Math.min(drag, at)} y="0" width={Math.abs(at - drag)} height="100" />}
        {refPoints && <polyline class="wb-ref" points={refPoints} />}
        <polyline class="wb-line" points={points} />
        <line class="wb-cursor" x1={at} x2={at} y1="0" y2="100" />
      </svg>
    </figure>
  )
}

const mix = (a: number[], b: number[], k: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(' ')})`
const GREY = [96, 100, 112]
const RED = [255, 69, 58]
const GREEN = [48, 209, 88]

/**
 * Trazada vista desde arriba. Con referencia se colorea por dónde ganas (verde) o pierdes (rojo) tiempo;
 * si no, por velocidad (azul lento, rojo rápido). Los números son las curvas: se tocan para verlas de cerca.
 */
function TrackMap({ lap, refLap, corners, from, to, at, selected, onSelect }: { lap: LapTrace; refLap?: LapTrace; corners: CornerInsight[]; from: number; to: number; at: number; selected?: number; onSelect?: (n?: number) => void }) {
  const { x, z, speed, t, step } = lap.profile
  const R = refLap?.profile
  const [paint, setPaint] = useState<'delta' | 'speed'>(R ? 'delta' : 'speed')
  const mode = R ? paint : 'speed'
  const box = useMemo(() => {
    const minX = Math.min(...x)
    const minZ = Math.min(...z)
    const w = Math.max(1, Math.max(...x) - minX)
    const h = Math.max(1, Math.max(...z) - minZ)
    const pad = Math.max(w, h) * 0.09
    return { view: `${minX - pad} ${minZ - pad} ${w + pad * 2} ${h + pad * 2}`, r: Math.max(w, h) * 0.022, cx: minX + w / 2, cz: minZ + h / 2 }
  }, [x, z])
  // tiempo ganado o perdido en cada tramo de 5 m, suavizado para que se lean zonas y no ruido
  const loss = useMemo(() => {
    if (!R) return []
    const n = Math.min(t.length, R.t.length) - 1
    const raw = Array.from({ length: n }, (_, i) => t[i + 1] - t[i] - (R.t[i + 1] - R.t[i]))
    const k = 3
    return raw.map((_, i) => {
      let s = 0
      let c = 0
      for (let j = Math.max(0, i - k); j <= Math.min(n - 1, i + k); j++, c++) s += raw[j]
      return s / c
    })
  }, [t, R])
  const lossScale = Math.max(2, ...loss.map(Math.abs)) * 0.6
  const lo = Math.min(...speed)
  const hi = Math.max(lo + 1, ...speed)
  const color = (i: number) =>
    mode === 'delta'
      ? mix(GREY, (loss[i] ?? 0) > 0 ? RED : GREEN, Math.min(1, Math.abs(loss[i] ?? 0) / lossScale))
      : `hsl(${220 - ((speed[i] - lo) / (hi - lo)) * 220} 90% 55%)`
  const label = (c: CornerInsight) => {
    const i = Math.max(0, Math.min(x.length - 1, Math.round(c.apexM / step)))
    const dx = x[i] - box.cx
    const dz = z[i] - box.cz
    const d = Math.hypot(dx, dz) || 1
    return { lx: x[i] + (dx / d) * box.r * 3.2, lz: z[i] + (dz / d) * box.r * 3.2 }
  }
  return (
    <div class="panel wb-map">
      <div class="wb-map-head">
        <h2>Mapa</h2>
        {R && (
          <div class="type-switch wb-paint" role="group" aria-label="Color del mapa">
            <button type="button" class={mode === 'delta' ? 'on' : ''} aria-pressed={mode === 'delta'} onClick={() => setPaint('delta')}>Ganas / pierdes</button>
            <button type="button" class={mode === 'speed' ? 'on' : ''} aria-pressed={mode === 'speed'} onClick={() => setPaint('speed')}>Velocidad</button>
          </div>
        )}
      </div>
      <svg viewBox={box.view} role="img" aria-label={mode === 'delta' ? 'Trazada: en rojo donde pierdes tiempo, en verde donde ganas' : 'Trazada coloreada por velocidad'}>
        {x.slice(1).map((_, i) => (
          <line x1={x[i]} y1={z[i]} x2={x[i + 1]} y2={z[i + 1]} stroke={color(i)} opacity={i >= from && i <= to ? 1 : 0.22} />
        ))}
        {corners.map((c) => {
          const { lx, lz } = label(c)
          return (
            <g class={`wb-map-n ${tone(c.lossMs)}${c.n === selected ? ' on' : ''}`} onClick={() => onSelect?.(c.n === selected ? undefined : c.n)}>
              <circle cx={lx} cy={lz} r={box.r * 1.6} />
              <text x={lx} y={lz} font-size={box.r * 1.9} text-anchor="middle" dominant-baseline="central">{c.n}</text>
            </g>
          )
        })}
        <circle class="wb-map-car" cx={x[at]} cy={z[at]} r={box.r} />
      </svg>
      <p class="muted wb-map-key">{mode === 'delta' ? 'Rojo: pierdes tiempo · verde: ganas · gris: igual' : 'Azul: lento · rojo: rápido'}</p>
    </div>
  )
}

/** Diagrama G-G: cuánto agarre se usa frenando, acelerando y girando. */
function GG({ channels, from, to, at }: { channels: Channel[]; from: number; to: number; at: number }) {
  const lat = channels.find((c) => c.key === 'glat')!.values
  const lon = channels.find((c) => c.key === 'glon')!.values
  const max = Math.max(1.5, ...lat.map(Math.abs), ...lon.map(Math.abs))
  const s = 100 / max
  return (
    <div class="panel wb-gg">
      <h2>G-G</h2>
      <svg viewBox="-108 -108 216 216" role="img" aria-label={`Diagrama de fuerzas G. En el cursor: lateral ${num(lat[at], 2)}, longitudinal ${num(lon[at], 2)}`}>
        <line x1="-100" x2="100" y1="0" y2="0" />
        <line y1="-100" y2="100" x1="0" x2="0" />
        {[1, 2, 3, 4].filter((r) => r <= max).map((r) => <circle class="wb-ring" r={r * s} />)}
        {lat.slice(from, to + 1).map((v, i) => <circle class="wb-dot" cx={v * s} cy={-lon[from + i] * s} r="1.4" />)}
        <circle class="wb-now" cx={lat[at] * s} cy={-lon[at] * s} r="5" />
      </svg>
      <p class="muted">Arriba aceleras, abajo frenas. Anillos cada 1 g.</p>
    </div>
  )
}
