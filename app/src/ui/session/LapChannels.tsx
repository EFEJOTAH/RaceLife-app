import { useMemo, useState } from 'preact/hooks'
import type { CornerInsight } from '../../analysis/corners'
import type { LapProfile } from '../../analysis/profile'
import { secs } from './gap'
import { PEDAL_COLOR } from './replayParts'

/** Qué trozo de vuelta enseñan los canales: entera o la curva que se mira. */
export type Range = 'lap' | 'corner'

/** Metros de pista que se ven alrededor de la curva. */
const AROUND_M = 150

type Row = { key: string; label: string; grow: number; values: number[]; color: string; area?: boolean; ref: number[][]; min: number; max: number; /** lo tuyo y, si hay, lo de la referencia */ read: (i: number) => [string, string?]; zero?: boolean; /** rayas de referencia, con su número */ ticks?: number[] }

/** En una curva el delta cuenta desde que entras en la ventana, así se ve lo que se va solo en ella. */
function rows(lap: LapProfile, refLap: LapProfile | undefined, pedals: boolean, from: number, to: number): Row[] {
  const pct = (a: number[]) => a.map((v) => v * 100)
  const deg = (a: number[]) => a.map((v) => v * 450)
  const total = refLap ? lap.t.slice(0, refLap.t.length).map((t, k) => (t - refLap.t[k]) / 1000) : []
  const delta = total.map((v) => v - (total[from] ?? 0))
  const gas = pct(lap.gas), brake = pct(lap.brake), steer = deg(lap.steer)
  const driven = pedals ? refLap : undefined
  const refGas = driven && pct(driven.gas), refBrake = driven && pct(driven.brake), refSteer = driven && deg(driven.steer)
  const refGear = refLap?.gear.some((g) => g > 0) ? refLap.gear : undefined
  const other = (values?: number[]) => (values ? [values] : [])
  const top = (a: number[], least: number) => a.reduce((m, v) => Math.max(m, Math.abs(v)), least)
  const gap = top(delta.slice(from, to + 1), 0.05) * 1.15, turn = top(steer, 30) * 1.1
  const versus = (i: number, mine: number[], theirs: number[] | undefined, unit: string): [string, string?] => {
    const ref = theirs?.[Math.min(i, theirs.length - 1)]
    return [`${Math.round(mine[i])}${unit}`, ref === undefined ? undefined : `${Math.round(ref)}${unit}`]
  }
  const fastestKmh = top(lap.speed, 1) * 1.04, slowestKmh = lap.speed.reduce((m, v) => Math.min(m, v), Infinity) * 0.9
  const by = fastestKmh - slowestKmh > 170 ? 100 : 50
  const all: Row[] = [
    {
      key: 'speed', label: 'Velocidad', grow: 2.4, values: lap.speed, color: '#f4f2ea', ref: other(refLap?.speed),
      min: slowestKmh, max: fastestKmh, ticks: [1, 2, 3, 4, 5, 6, 7, 8].map((k) => k * by).filter((v) => v > slowestKmh && v < fastestKmh * 0.97),
      read: (i) => versus(i, lap.speed, refLap?.speed, ' km/h'),
    },
    {
      key: 'delta', label: from ? 'Diferencia en este tramo' : 'Diferencia', grow: 1.4, values: delta, color: '#f4f2ea', ref: [], zero: true,
      min: -gap, max: gap,
      read: (i) => [secs((delta[Math.min(i, delta.length - 1)] ?? 0) * 1000)],
    },
    {
      key: 'brake', label: 'Freno', grow: 1.2, values: brake, color: PEDAL_COLOR.brake, area: true, ref: other(refBrake), ticks: [50, 100],
      min: -3, max: 106, read: (i) => versus(i, brake, refBrake, ' %'),
    },
    {
      key: 'gas', label: 'Acelerador', grow: 1.2, values: gas, color: PEDAL_COLOR.gas, area: true, ref: other(refGas), ticks: [50, 100],
      min: -3, max: 106, read: (i) => versus(i, gas, refGas, ' %'),
    },
    {
      key: 'gear', label: 'Marcha', grow: 0.8, values: lap.gear, color: '#b98bff', ref: other(refGear),
      min: 0, max: top(lap.gear, 6) + 0.5, read: (i) => versus(i, lap.gear, refGear, 'ª'),
    },
    {
      key: 'steer', label: 'Volante', grow: 1, values: steer, color: '#4cc9ff', ref: other(refSteer), zero: true,
      min: -turn, max: turn, read: (i) => versus(i, steer, refSteer, '°'),
    },
  ]
  if (lap.slip) {
    all.push({
      key: 'slip', label: 'Bloqueo y patinaje', grow: 1, values: lap.slip.map((v) => Math.max(-100, Math.min(100, v))), color: '#ff9a5c', ref: other(refLap?.slip), zero: true,
      min: -106, max: 106, read: (i) => versus(i, lap.slip!, refLap?.slip, ' %'),
    })
  }
  return refLap ? all : all.filter((r) => r.key !== 'delta')
}

type Brake = { m: number; ref: boolean }

/** Los canales de la vuelta, apilados y con un solo cursor. Arrastrar por encima avanza la vuelta. */
export function LapChannels({ lap, refLap, pedals, at, range, setRange, corner, corners, onSeek }: { lap: LapProfile; refLap?: LapProfile; /** el juego da los pedales de la referencia */ pedals: boolean; at: number; range: Range; setRange: (r: Range) => void; corner?: CornerInsight; corners: CornerInsight[]; onSeek: (ms: number) => void }) {
  const [hover, setHover] = useState<number>()
  const [more, setMore] = useState(false)
  // la ventana no se mueve mientras arrastras: si no, las gráficas saltarían bajo el dedo al cambiar de curva
  const [held, setHeld] = useState<[number, number]>()
  const last = lap.speed.length - 1
  const near = range === 'corner' && !!corner
  // la ventana va por curvas, no sigue al coche: quieta se compara mejor
  const from = held ? held[0] : near ? Math.max(0, Math.floor((corner.startM - AROUND_M) / lap.step)) : 0
  const to = held ? held[1] : near ? Math.min(last, Math.max(from + 2, Math.ceil((corner.endM + AROUND_M) / lap.step))) : last
  const span = to - from
  const list = useMemo(() => rows(lap, refLap, pedals, from, to), [lap, refLap, pedals, from, to])
  const seen = list.filter((r) => more || !['gear', 'steer', 'slip'].includes(r.key))
  const x = (k: number) => ((k - from) / (span || 1)) * 100
  const shown = hover ?? at
  // dónde empiezas a frenar (tú y la referencia) en la curva que se mira
  const brakes = useMemo<Brake[]>(() => (corner ? [{ m: corner.startM, ref: false }, ...(refLap && corner.ref ? [{ m: corner.ref.brakeStartM, ref: true }] : [])] : []), [corner, refLap])

  const index = (e: PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    return Math.round(from + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * span)
  }
  const seek = (i: number) => onSeek(lap.t[Math.max(0, Math.min(last, i))])
  const jump = Math.round(10 / lap.step) || 1
  // en la vuelta entera de un circuito largo no caben todos los números: se salta el que pisaría al anterior
  let shownAt = -10
  const labels = corners.filter((c) => {
    const k = c.apexM / lap.step
    if (k < from || k > to || x(k) - shownAt < 3.5) return false
    shownAt = x(k)
    return true
  })

  return (
    <div class="panel tr">
      <div class="tr-top">
        <div class="lb-tabs" role="group" aria-label="Cuánta vuelta se ve">
          <button type="button" aria-pressed={range === 'lap'} onClick={() => setRange('lap')}>Vuelta entera</button>
          <button type="button" aria-pressed={range === 'corner'} onClick={() => setRange('corner')}>Curva {corner?.n}</button>
        </div>
        <button type="button" class="tr-more" aria-pressed={more} onClick={() => setMore(!more)}>{lap.slip ? 'Marcha, volante y ruedas' : 'Marcha y volante'}</button>
      </div>
      <div class="tr-turns" aria-hidden="true">{labels.map((c) => <span key={c.n} style={{ left: `${x(c.apexM / lap.step)}%` }}>{c.n}</span>)}</div>
      <div class="tr-rows" tabIndex={0} role="slider" aria-label="Punto de la vuelta" aria-valuemin={0} aria-valuemax={last} aria-valuenow={at} aria-valuetext={`${Math.round(at * lap.step)} metros`}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setHeld([from, to]); seek(index(e)) }}
        onPointerMove={(e) => { const i = index(e); setHover(i); if (held && e.buttons) seek(i) }}
        onLostPointerCapture={() => setHeld(undefined)}
        onPointerLeave={() => setHover(undefined)}
        onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); seek(at + (e.key === 'ArrowLeft' ? -jump : jump)) } }}>
        {seen.map((row) => <Plot key={row.key} row={row} from={from} to={to} step={lap.step} at={at} hover={hover} value={row.read(shown)} brakes={brakes} />)}
      </div>
      <div class="tr-axis" aria-hidden="true">{[0, 0.25, 0.5, 0.75, 1].map((f) => <span key={f}>{Math.round((from + span * f) * lap.step)} m</span>)}</div>
    </div>
  )
}

function Plot({ row, from, to, step, at, hover, value, brakes }: { row: Row; from: number; to: number; step: number; at: number; hover?: number; value: [string, string?]; brakes: Brake[] }) {
  const first = row.key === 'speed' && !!value[1] // la primera gráfica dice cuál es cada línea
  const x = (k: number) => ((k - from) / (to - from || 1)) * 100
  const y = (v: number) => 97 - ((v - row.min) / (row.max - row.min || 1)) * 94
  // los trazos no dependen de dónde esté el cursor: solo se rehacen cuando cambia lo que se ve
  const art = useMemo(() => {
    const zero = y(0)
    const line = (v: number[], map: (n: number) => number = (n) => n) => {
      let d = ''
      for (let k = from; k <= Math.min(to, v.length - 1); k++) d += `${d ? 'L' : 'M'}${x(k).toFixed(2)} ${y(map(v[k])).toFixed(1)}`
      return d
    }
    const under = (d: string, v: number[], base: number) => (d ? `${d}L${x(Math.min(to, v.length - 1)).toFixed(2)} ${base}L0 ${base}Z` : '')
    const delta = row.key === 'delta' ? row.values : undefined
    return (
      <>
        {row.ticks?.map((v) => <line key={v} x1="0" x2="100" y1={y(v)} y2={y(v)} class="tr-grid" />)}
        {row.zero && <line x1="0" x2="100" y1={zero} y2={zero} class="tr-zero" />}
        {brakes.map((b) => (b.m / step >= from && b.m / step <= to ? <line key={String(b.ref)} x1={x(b.m / step)} x2={x(b.m / step)} y1="0" y2="100" class={b.ref ? 'tr-brake ref' : 'tr-brake'} /> : null))}
        {delta && <path d={under(line(delta, (v) => Math.max(0, v)), delta, zero)} fill="var(--t-yellow)" opacity=".4" />}
        {delta && <path d={under(line(delta, (v) => Math.min(0, v)), delta, zero)} fill="var(--t-green)" opacity=".4" />}
        {row.ref.map((v) => <path d={line(v)} class="tr-ref" />)}
        {row.area && <path d={under(line(row.values), row.values, y(Math.max(0, row.min)))} fill={row.color} opacity=".18" />}
        <path d={line(row.values)} class="tr-line" stroke={row.color} />
      </>
    )
  }, [row, from, to, step, brakes])
  return (
    <div class="tr-row" style={{ flexGrow: row.grow }}>
      <div class="tr-name"><span>{row.label}</span><b style={{ color: row.color }}>{first && <span class="tr-who">Tú </span>}{value[0]}</b>{value[1] && <em>{first && <span class="tr-who">Ref. </span>}{value[1]}</em>}</div>
      <div class="tr-plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {art}
          {hover !== undefined && <line x1={x(hover)} x2={x(hover)} y1="0" y2="100" class="tr-hover" />}
          {at >= from && at <= to && <line x1={x(at)} x2={x(at)} y1="0" y2="100" class="tr-cursor" />}
        </svg>
        {row.key === 'speed' && row.ticks?.map((v) => <small key={v} style={{ top: `${y(v)}%` }}>{v}</small>)}
      </div>
    </div>
  )
}
