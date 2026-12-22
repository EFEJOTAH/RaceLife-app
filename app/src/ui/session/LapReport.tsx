import { useMemo, useState } from 'preact/hooks'
import { analyzeLap, headline, type CornerInsight, type CornerMetrics, type PhaseName } from '../../analysis/corners'
import type { LapProfile } from '../../analysis/profile'
import { fmtLapTime } from '../../domain/lapTime'
import type { LapTrace } from '../../domain/types'
import { Replay } from './Replay'
import { secs, tone } from './Workbench'

/** Menos de esto en una curva es ruido: ni pierdes ni ganas. */
const NOISE_MS = 30
const PHASES: Record<PhaseName, string> = { braking: 'Frenada', entry: 'Entrada', apex: 'Vértice', exit: 'Salida' }

const kindOf = (ms: number) => (ms > NOISE_MS ? 'lose' : ms < -NOISE_MS ? 'gain' : 'even')

/** La curva en la que está el coche; pasada una, la siguiente. */
function focusAt(corners: CornerInsight[], m: number): number {
  let i = 0
  while (i + 1 < corners.length && corners[i + 1].startM <= m + 1) i++
  return corners[i] && m > corners[i].endM + 40 && i + 1 < corners.length ? i + 1 : i
}

/** Qué trozo de vuelta enseñan los canales: entera, la curva que se mira o el que se ha marcado arrastrando. */
type Range = 'lap' | 'corner'

/**
 * El análisis de una vuelta: cuánto y dónde se pierde arriba; debajo, los canales con la ficha de la curva y, al lado,
 * la cámara a bordo y el mapa. Todo va con el mismo reloj: elegir una curva lleva allí.
 */
export type Sectors = { mine?: number[]; ref?: number[]; best?: number[] }

export function LapReport({ lap, refLap, sectors }: { lap: LapTrace; refLap?: LapTrace; sectors?: Sectors }) {
  const p = lap.profile
  // sin referencia se compara consigo misma: salen las curvas y tus datos, sin diferencias
  const corners = useMemo(() => analyzeLap(p, (refLap ?? lap).profile).corners, [lap, refLap])
  const msAt = (m: number) => p.t[Math.max(0, Math.min(p.t.length - 1, Math.round(m / p.step)))] ?? 0
  // con referencia se abre por donde más se pierde; sin ella, la vuelta entera
  const worst = [...corners].sort((a, b) => b.lossMs - a.lossMs)[0]
  const lossy = !!refLap && !!worst && worst.lossMs > NOISE_MS
  const [ms, setMs] = useState(() => (lossy ? msAt(worst.startM) : 0))
  const [range, setRange] = useState<Range>(lossy ? 'corner' : 'lap')
  const at = sampleAt(p, ms)
  const focus = focusAt(corners, at * p.step)
  const corner = corners[focus] as CornerInsight | undefined
  const goTo = (c: CornerInsight) => {
    setMs(msAt(c.startM))
    setRange('corner')
  }
  return (
    <>
      <Wall lap={lap} refLap={refLap} sectors={sectors} corners={corners} focus={focus} goTo={goTo} />
      <div class="an">
        <div class="an-main">
          <Channels lap={p} refLap={refLap?.profile} at={at} range={range} setRange={setRange} corner={corner} corners={corners} onSeek={setMs} />
          {corner && <Detail corner={corner} compared={!!refLap} prev={corners[focus - 1]} next={corners[focus + 1]} goTo={goTo} />}
        </div>
        <Replay lap={lap} refLap={refLap} ms={ms} setMs={setMs} />
      </div>
    </>
  )
}

/** Muestra de la vuelta que toca en el instante `ms`. */
function sampleAt(p: LapProfile, ms: number): number {
  let lo = 0, hi = p.t.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (p.t[mid] <= ms) lo = mid
    else hi = mid - 1
  }
  return lo
}

/** Tiempo de sector con los colores de cronometraje: morado el mejor tuyo, verde mejor que la referencia, amarillo peor. */
function SectorRows({ mine, ref, best }: Sectors) {
  if (mine?.length !== 3) return null
  return (
    <ul class="tm-sectors">
      {mine.map((v, i) => {
        const other = ref?.[i]
        const kind = best && v <= best[i] ? 'best' : other === undefined ? '' : v < other ? 'faster' : v > other ? 'slower' : ''
        return (
          <li key={i} class={kind}>
            <span>S{i + 1}</span>
            <b>{fmtLapTime(v)}</b>
            <em>{other === undefined ? '' : secs(v - other)}</em>
          </li>
        )
      })}
    </ul>
  )
}

/** El muro de boxes: tu tiempo, tus sectores y las tres curvas donde está el tiempo. El mapa es el de la repetición. */
function Wall({ lap, refLap, sectors, corners, focus, goTo }: { lap: LapTrace; refLap?: LapTrace; sectors?: Sectors; corners: CornerInsight[]; focus: number; goTo: (c: CornerInsight) => void }) {
  const total = refLap ? lap.ms - refLap.ms : 0
  const worst = useMemo(() => (refLap ? [...corners].sort((a, b) => b.lossMs - a.lossMs).filter((c) => c.lossMs > NOISE_MS).slice(0, 3) : []), [corners, refLap])
  return (
    <div class="panel tm">
      <div class="tm-times">
        <b class="tm-lap">{fmtLapTime(lap.ms)}</b>
        {refLap ? (
          <p class="tm-versus"><b class={`tm-gap ${tone(total)}`}>{secs(total)}</b><span class="tm-ref">frente a <b>{fmtLapTime(refLap.ms)}</b></span></p>
        ) : <p class="tm-versus"><span class="tm-ref">Sin vuelta de referencia</span></p>}
      </div>
      <SectorRows {...sectors} />
      <div class="tm-top">
        <h2>Dónde ganar tiempo</h2>
        {worst.map((c) => (
          <button type="button" key={c.n} aria-current={corners[focus] === c} onClick={() => goTo(c)}>
            <b>Curva {c.n}</b>
            <em>{secs(c.lossMs)}</em>
            <span>{headline(c)}</span>
          </button>
        ))}
        {worst.length === 0 && <p class="tm-empty">{refLap ? 'Vas igual o mejor que la referencia en todas las curvas.' : 'Da otra vuelta en este circuito (se guarda sola) o elige una en «Comparar con»: te diré en qué curvas ganar tiempo.'}</p>}
      </div>
    </div>
  )
}

/** Los datos de una curva que se comparan. `better` dice hacia dónde es bueno el cambio (0: depende). */
const METRICS: { key: keyof CornerMetrics; label: string; unit: string; scale?: number; better: 1 | 0 }[] = [
  { key: 'brakeStartM', label: 'Empiezas a frenar', unit: 'm', better: 0 },
  { key: 'brakePeak', label: 'Freno máximo', unit: '%', scale: 100, better: 0 },
  { key: 'entrySpeed', label: 'Velocidad de entrada', unit: 'km/h', better: 1 },
  { key: 'apexSpeed', label: 'Velocidad de vértice', unit: 'km/h', better: 1 },
  { key: 'exitSpeed', label: 'Velocidad de salida', unit: 'km/h', better: 1 },
]
const signed = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0')

function Arrow({ d }: { d: string }) {
  return <svg class="rp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={d} /></svg>
}

/** La ficha de la curva: en qué fase se va el tiempo y tus datos frente a la referencia. */
function Detail({ corner: c, compared, prev, next, goTo }: { corner: CornerInsight; compared: boolean; prev?: CornerInsight; next?: CornerInsight; goTo: (c: CornerInsight) => void }) {
  const most = Math.max(60, ...Object.values(c.phases).map(Math.abs))
  const tips = c.tips.filter((t) => !/^(Perdiste|Ganaste) .* en (la|el) /.test(t)).slice(-2)
  return (
    <div class="panel cd">
      <header class="cd-head">
        <button type="button" aria-label="Curva anterior" disabled={!prev} onClick={() => prev && goTo(prev)}><Arrow d="M15 5l-7 7 7 7" /></button>
        <h2>Curva {c.n}</h2>
        <button type="button" aria-label="Curva siguiente" disabled={!next} onClick={() => next && goTo(next)}><Arrow d="M9 5l7 7-7 7" /></button>
        {compared && <b class={kindOf(c.lossMs)}>{secs(c.lossMs)}</b>}
      </header>
      {compared && (
        <ul class="cd-phases">
          {(Object.keys(PHASES) as PhaseName[]).map((k) => (
            <li key={k} class={kindOf(c.phases[k])}>
              <span>{PHASES[k]}</span>
              <b>{secs(c.phases[k])}</b>
              <i><u style={{ width: `${(Math.abs(c.phases[k]) / most) * 50}%`, [c.phases[k] >= 0 ? 'left' : 'right']: '50%' }} /></i>
            </li>
          ))}
        </ul>
      )}
      <dl class="cd-data">
        {METRICS.map((m) => {
          const mine = Math.round(c.lap[m.key] * (m.scale ?? 1)), theirs = c.ref ? Math.round(c.ref[m.key] * (m.scale ?? 1)) : undefined
          const diff = theirs === undefined ? undefined : mine - theirs
          const kind = !m.better || !diff || Math.abs(diff) < 3 ? '' : diff > 0 ? 'gain' : 'lose'
          return (
            <div key={m.key}>
              <dt>{m.label}</dt>
              <dd>
                <b>{mine}<small>{m.unit}</small></b>
                {compared && <span><i>ref. {theirs ?? '—'}</i><u class={kind}>{diff === undefined ? '—' : signed(diff)}</u></span>}
              </dd>
            </div>
          )
        })}
      </dl>
      {compared && tips.length > 0 && <p class="cd-tips">{tips.join(' ')}</p>}
    </div>
  )
}

/** Metros de pista que se ven alrededor de la curva. */
const AROUND_M = 150

type Series = { values: number[]; color: string; area?: boolean }
type Row = { key: string; label: string; grow: number; series: Series[]; ref: number[][]; min: number; max: number; read: (i: number) => string; zero?: boolean }

/** `zero`: en una curva el delta cuenta desde que entras en la ventana, así se ve lo que se va solo en ella. */
function rows(lap: LapProfile, refLap: LapProfile | undefined, from: number, to: number): Row[] {
  const pct = (a: number[]) => a.map((v) => v * 100)
  const deg = (a: number[]) => a.map((v) => v * 450)
  const total = refLap ? lap.t.slice(0, refLap.t.length).map((t, k) => (t - refLap.t[k]) / 1000) : []
  const delta = total.map((v) => v - (total[from] ?? 0))
  const gas = pct(lap.gas), brake = pct(lap.brake), steer = deg(lap.steer)
  const top = (a: number[], least: number) => a.reduce((m, v) => Math.max(m, Math.abs(v)), least)
  const gap = top(delta.slice(from, to + 1), 0.05) * 1.15, turn = top(steer, 30) * 1.1
  const versus = (i: number, mine: number[], theirs: number[] | undefined, unit: string) => {
    const other = theirs?.[Math.min(i, theirs.length - 1)]
    return `${Math.round(mine[i])}${unit}${other === undefined ? '' : ` · ref. ${Math.round(other)}`}`
  }
  const all: Row[] = [
    {
      key: 'speed', label: 'Velocidad', grow: 2.4, series: [{ values: lap.speed, color: '#f5b83d' }], ref: refLap ? [refLap.speed] : [],
      min: lap.speed.reduce((m, v) => Math.min(m, v), Infinity) * 0.9, max: top(lap.speed, 1) * 1.04,
      read: (i) => versus(i, lap.speed, refLap?.speed, ' km/h'),
    },
    {
      key: 'delta', label: from ? 'Tiempo que pierdes en este tramo' : 'Tiempo frente a la referencia', grow: 1.4, series: [{ values: delta, color: '#f4f5f7' }], ref: [], zero: true,
      min: -gap, max: gap,
      read: (i) => secs((delta[Math.min(i, delta.length - 1)] ?? 0) * 1000),
    },
    {
      key: 'brake', label: 'Freno', grow: 1.2, series: [{ values: brake, color: '#ff453a', area: true }], ref: refLap ? [pct(refLap.brake)] : [],
      min: -3, max: 106, read: (i) => versus(i, brake, refLap && pct(refLap.brake), ' %'),
    },
    {
      key: 'gas', label: 'Acelerador', grow: 1.2, series: [{ values: gas, color: '#30d158', area: true }], ref: refLap ? [pct(refLap.gas)] : [],
      min: -3, max: 106, read: (i) => versus(i, gas, refLap && pct(refLap.gas), ' %'),
    },
    {
      key: 'gear', label: 'Marcha', grow: 0.8, series: [{ values: lap.gear, color: '#bf7bff' }], ref: refLap ? [refLap.gear] : [],
      min: 0, max: top(lap.gear, 6) + 0.5, read: (i) => versus(i, lap.gear, refLap?.gear, 'ª'),
    },
    {
      key: 'steer', label: 'Volante', grow: 1, series: [{ values: steer, color: '#4cc9ff' }], ref: refLap ? [deg(refLap.steer)] : [], zero: true,
      min: -turn, max: turn, read: (i) => versus(i, steer, refLap && deg(refLap.steer), '°'),
    },
  ]
  return refLap ? all : all.filter((r) => r.key !== 'delta')
}

type Brake = { m: number; ref: boolean }

function Channels({ lap, refLap, at, range, setRange, corner, corners, onSeek }: { lap: LapProfile; refLap?: LapProfile; at: number; range: Range; setRange: (r: Range) => void; corner?: CornerInsight; corners: CornerInsight[]; onSeek: (ms: number) => void }) {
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
  const list = useMemo(() => rows(lap, refLap, from, to), [lap, refLap, from, to])
  const seen = list.filter((r) => more || (r.key !== 'gear' && r.key !== 'steer'))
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
        <div class="rp-seg" role="group" aria-label="Cuánta vuelta se ve">
          <button type="button" aria-pressed={range === 'lap'} onClick={() => setRange('lap')}>Vuelta entera</button>
          <button type="button" aria-pressed={range === 'corner'} onClick={() => setRange('corner')}>Curva {corner?.n}</button>
        </div>
        <button type="button" class="tr-more" aria-pressed={more} onClick={() => setMore(!more)}>Marcha y volante</button>
        {refLap && <span class="tr-key"><i />Tú<i class="ref" />Referencia</span>}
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

function Plot({ row, from, to, step, at, hover, value, brakes }: { row: Row; from: number; to: number; step: number; at: number; hover?: number; value: string; brakes: Brake[] }) {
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
    const delta = row.key === 'delta' ? row.series[0].values : undefined
    return (
      <>
        {row.zero && <line x1="0" x2="100" y1={zero} y2={zero} class="tr-zero" />}
        {brakes.map((b) => (b.m / step >= from && b.m / step <= to ? <line key={String(b.ref)} x1={x(b.m / step)} x2={x(b.m / step)} y1="0" y2="100" class={b.ref ? 'tr-brake ref' : 'tr-brake'} /> : null))}
        {delta && <path d={under(line(delta, (v) => Math.max(0, v)), delta, zero)} fill="#ff453a" opacity=".35" />}
        {delta && <path d={under(line(delta, (v) => Math.min(0, v)), delta, zero)} fill="#30d158" opacity=".35" />}
        {row.ref.map((v) => <path d={line(v)} class="tr-ref" />)}
        {row.series.map((s) => (
          <>
            {s.area && <path d={under(line(s.values), s.values, y(Math.max(0, row.min)))} fill={s.color} opacity=".18" />}
            <path d={line(s.values)} class="tr-line" stroke={s.color} />
          </>
        ))}
      </>
    )
  }, [row, from, to, step, brakes])
  return (
    <div class="tr-row" style={{ flexGrow: row.grow }}>
      <div class="tr-name"><span><i style={{ background: row.series[0].color }} />{row.label}</span><b>{value}</b></div>
      <div class="tr-plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {art}
          {hover !== undefined && <line x1={x(hover)} x2={x(hover)} y1="0" y2="100" class="tr-hover" />}
          {at >= from && at <= to && <line x1={x(at)} x2={x(at)} y1="0" y2="100" class="tr-cursor" />}
        </svg>
      </div>
    </div>
  )
}
