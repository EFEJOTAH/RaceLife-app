// Tú contra tu fantasma: lo que llevas, día a día, frente al periodo de antes. Entre las dos líneas, la ventaja (o lo que te saca).
import { useId, useState } from 'preact/hooks'
import type { Period } from '../../domain/period'
import { useWidth } from './useWidth'

const say = (iso: string, opts: Intl.DateTimeFormatOptions) => new Date(`${iso}T12:00`).toLocaleDateString('es-ES', opts)

/** Unas pocas marcas en números redondos, del cero hacia arriba. */
export function ticks(max: number, count = 4): number[] {
  if (max <= 0) return [0]
  const raw = max / count, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= raw)!
  return Array.from({ length: Math.ceil(max / step - 1e-9) + 1 }, (_, i) => step * i)
}

/** Qué días se rotulan debajo: los de la semana, uno de cada siete en el mes, los meses del año. */
function axis(days: string[], p: Period, width: number): [number, string][] {
  if (p.span === 'week') return days.map((d, i) => [i, say(d, { weekday: 'short' })])
  if (p.span === 'month') return days.flatMap((d, i) => (i % 7 === 0 ? [[i, String(Number(d.slice(8)))] as [number, string]] : []))
  const months = days.flatMap((d, i) => (d.endsWith('-01') ? [[i, d] as [number, string]] : [])), room = Math.max(2, Math.floor(width / 64))
  if (months.length > 2) { const every = Math.ceil(months.length / room); return months.filter((_, i) => i % every === 0).map(([i, d]) => [i, say(d, d.slice(5, 7) === '01' && p.span !== 'year' ? { month: 'short', year: '2-digit' } : { month: 'short' })]) }
  const every = Math.max(1, Math.ceil(days.length / room))
  return days.flatMap((d, i) => (i % every === 0 ? [[i, say(d, { day: 'numeric', month: 'short' })] as [number, string]] : []))
}

export function Versus({ days, period, mine, ghost, ghostName, show, tick, note, alt }: {
  days: string[]; period: Period; mine: number[]; ghost?: number[]; ghostName?: string
  show: (n: number) => string; tick: (n: number) => string; note: (date: string) => string; alt: string
}) {
  const [box, width] = useWidth<HTMLDivElement>(), id = useId(), [at, setAt] = useState<number>()
  const small = width < 560, H = small ? 250 : 340, pad = { l: small ? 34 : 46, r: small ? 80 : 112, t: 16, b: 28 }
  const n = days.length, marks = ticks(Math.max(mine.at(-1) ?? 0, ghost?.at(-1) ?? 0)), top = marks.at(-1) || 1
  const x = (i: number) => pad.l + ((i + 1) / n) * (width - pad.l - pad.r), y = (v: number) => H - pad.b - (v / top) * (H - pad.t - pad.b)
  const path = (v: number[]) => `M${x(-1)} ${y(0)}` + v.map((k, i) => `L${x(i).toFixed(1)} ${y(k).toFixed(1)}`).join('')
  // el de antes puede tener un día más o menos: el sobrante cae en el último
  const past = ghost && Array.from({ length: n }, (_, i) => (i === n - 1 ? ghost.at(-1)! : (ghost[i] ?? ghost.at(-1)!)))
  const last = mine.length - 1, end = { me: y(mine[last] ?? 0), it: past ? y(past[n - 1]) : 0 }
  // los dos nombres al final de sus líneas, sin pisarse
  const near = past && x(n - 1) - x(last) < 76 && Math.abs(end.me - end.it) < 42, push = near ? (42 - Math.abs(end.me - end.it)) / 2 : 0, up = end.me <= end.it ? -1 : 1
  const between = past && `${path(mine)}${past.slice(0, last + 1).map((v, i) => `L${x(i).toFixed(1)} ${y(v).toFixed(1)}`).reverse().join('')}Z`
  const pick = (e: PointerEvent) => {
    const px = e.clientX - (e.currentTarget as Element).getBoundingClientRect().left
    setAt(Math.min(n - 1, Math.max(0, Math.round(((px - pad.l) / (width - pad.l - pad.r)) * n) - 1)))
  }
  const key = (e: KeyboardEvent) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (move) { e.preventDefault(); setAt((i) => Math.min(n - 1, Math.max(0, (i ?? last) + move))) }
    if (e.key === 'Escape') setAt(undefined)
  }
  const drawn = `${period.from}${period.to}${alt}`
  return (
    <div class="versus" ref={box} style={{ height: `${H}px` }} tabIndex={0} role="img" aria-label={alt} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setAt(undefined)} onKeyDown={key} onBlur={() => setAt(undefined)}>
      {width > 0 && (
        <svg width={width} height={H} aria-hidden="true">
          <defs>
            <linearGradient id={`${id}g`} x2="0" y2="1"><stop offset="0" stop-color="var(--lime)" stop-opacity=".34" /><stop offset="1" stop-color="var(--lime)" stop-opacity="0" /></linearGradient>
            {past && <><clipPath id={`${id}a`}><path d={`${path(past)}V0H${x(-1)}Z`} /></clipPath><clipPath id={`${id}b`}><path d={`${path(past)}V${H}H${x(-1)}Z`} /></clipPath></>}
          </defs>
          {marks.map((v) => <g key={v} class="rule"><path d={`M${pad.l} ${y(v)}H${width - pad.r}`} /><text x={pad.l - 8} y={y(v) + 4} text-anchor="end">{tick(v)}</text></g>)}
          {axis(days, period, width - pad.l - pad.r).map(([i, label]) => <text key={i} class="when" x={x(period.span === 'week' || period.span === 'month' ? i : i - 1)} y={H - 6} text-anchor="middle">{label}</text>)}
          <g class="run" key={drawn}>
            {between
              ? <><path d={between} class="ahead" clip-path={`url(#${id}a)`} /><path d={between} class="behind" clip-path={`url(#${id}b)`} /></>
              : <path d={`${path(mine)}V${y(0)}H${x(-1)}Z`} fill={`url(#${id}g)`} />}
            {past && <path d={path(past)} class="ghost" />}
            <path d={path(mine)} class="me" />
          </g>
          {past && <text class="tag" x={x(n - 1) + 9} y={end.it - up * push}><tspan>{show(past[n - 1])}</tspan><tspan x={x(n - 1) + 9} dy="17">{ghostName}</tspan></text>}
          <circle key={`o${drawn}`} class="now" cx={x(last)} cy={end.me} r="6" />
          <text key={`t${drawn}`} class="tag mine" x={x(last) + 12} y={end.me + up * push + (near ? 0 : 4)}><tspan>{show(mine[last] ?? 0)}</tspan></text>
          {at !== undefined && (
            <g class="cross"><path d={`M${x(at)} ${pad.t}V${H - pad.b}`} />{past && <circle cx={x(at)} cy={y(past[at])} r="4.5" />}{at <= last && <circle class="me" cx={x(at)} cy={y(mine[at])} r="5.5" />}</g>
          )}
        </svg>
      )}
      {at !== undefined && width > 0 && (
        <div class="chart-tip" style={{ left: `${Math.min(width - 104, Math.max(104, x(at)))}px`, top: `${pad.t}px` }}>
          <span>{say(days[at], { weekday: 'long', day: 'numeric', month: 'long' })}</span>
          {at <= last && <b class="me">{show(mine[at])}</b>}
          {past && <b class="ghost">{show(past[at])}<small>{ghostName}</small></b>}
          {at <= last && note(days[at]) && <small>{note(days[at])}</small>}
        </div>
      )}
    </div>
  )
}
