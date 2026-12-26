// Tus vueltas medidas: cuánto tardaste y cuánto gastaste en cada una. En color, las que van a ritmo y cuentan para el cálculo.
import { useState } from 'preact/hooks'
import type { FuelLap } from '../../domain/fuel'
import { fmtLapTime } from '../../domain/lapTime'
import { dec, fmtDate } from '../../lib/format'
import { useWidth } from '../activities/useWidth'

type Lap = FuelLap & { date: string }

export function LapDots({ laps, used, top, chosen, onPick }: { laps: Lap[]; used: Lap[]; top: number; chosen?: Lap; onPick: (l: Lap) => void }) {
  const [box, width] = useWidth<HTMLDivElement>(), [at, setAt] = useState<number>()
  const H = width < 400 ? 180 : 300, pad = { l: 46, r: 20, t: 14, b: 30 }
  const best = Math.min(...laps.map((l) => l.ms))
  // una vuelta parado en la hierba no puede aplastar a las demás contra el borde
  const far = Math.max(best * 1.04, Math.min(Math.max(...laps.map((l) => l.ms)), best * 1.25))
  const lows = laps.map((l) => l.litres), room = Math.max(0.1, Math.max(...lows) - Math.min(...lows)) * 0.25, lo = Math.max(0, Math.min(...lows) - room), hi = Math.max(...lows) + room
  const x = (ms: number) => pad.l + 8 + ((Math.min(ms, far) - best) / (far - best)) * (width - pad.l - pad.r - 8), y = (v: number) => H - pad.b - ((v - lo) / (hi - lo)) * (H - pad.t - pad.b)
  const near = (e: PointerEvent | MouseEvent) => {
    const b = (e.currentTarget as Element).getBoundingClientRect(), px = e.clientX - b.left, py = e.clientY - b.top
    return laps.reduce((m, l, i) => (Math.hypot(x(l.ms) - px, y(l.litres) - py) < Math.hypot(x(laps[m].ms) - px, y(laps[m].litres) - py) ? i : m), 0)
  }
  const key = (e: KeyboardEvent) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (move) { e.preventDefault(); setAt((i) => ((i ?? (move > 0 ? -1 : 0)) + move + laps.length) % laps.length) }
    if (e.key === 'Enter' && at !== undefined) onPick(laps[at])
  }
  const lap = at === undefined ? undefined : laps[at]
  return (
    <div class="lap-dots" ref={box} style={{ height: `${H}px` }} tabIndex={0} role="group" aria-label={`${laps.length} vueltas medidas. Con las flechas las recorres y con Intro usas una.`}
      onPointerMove={(e) => setAt(near(e))} onPointerLeave={() => setAt(undefined)} onClick={(e) => onPick(laps[near(e)])} onKeyDown={key} onBlur={() => setAt(undefined)}>
      {width > 0 && (
        <svg width={width} height={H} aria-hidden="true">
          {[hi - room, lo + room].filter((v, i, a) => !i || a[0] - v > 0.02).map((v) => <g key={v} class="rule"><path d={`M${pad.l} ${y(v)}H${width - pad.r}`} /><text x={pad.l - 8} y={y(v) + 5} text-anchor="end">{dec(v, 2)}</text></g>)}
          <text x={pad.l + 8} y={H - 6}>{fmtLapTime(best)}</text>
          <text x={width - pad.r} y={H - 6} text-anchor="end">+{dec((far - best) / 1000)} s</text>
          {laps.map((l, i) => <circle key={i} class={used.includes(l) ? 'on' : ''} cx={x(l.ms)} cy={y(l.litres)} r={used.includes(l) ? 6 : 4.5} />)}
          {(chosen ? [chosen] : used.filter((l) => l.litres === top).slice(-1)).map((l) => <circle key="ring" class="ring" cx={x(l.ms)} cy={y(l.litres)} r="11" />)}
          {lap && <circle class="ring at" cx={x(lap.ms)} cy={y(lap.litres)} r="9" />}
        </svg>
      )}
      {lap && width > 0 && (
        <div class="chart-tip" role="status" style={{ left: `${Math.min(width - 104, Math.max(104, x(lap.ms)))}px`, top: `${y(lap.litres) > 110 ? 0 : 112}px` }}>
          <b>{dec(lap.litres, 2)} L</b><span>{fmtLapTime(lap.ms)}</span><small>{fmtDate(lap.date)}</small>
        </div>
      )}
    </div>
  )
}
