// La gasolina que llevas en cada vuelta de la carrera: baja hasta la meta y sube en las paradas, que se arrastran a la vuelta que quieras.
import { useState } from 'preact/hooks'
import { levelAt, type FuelPlan } from '../../domain/fuel'
import { dec } from '../../lib/format'
import { ticks } from '../activities/Versus'
import { useWidth } from '../activities/useWidth'

export function Stint({ plan, perLap, tank, onMove }: { plan: FuelPlan; perLap: number; tank?: number; onMove: (stop: number, lap: number) => void }) {
  const [box, width] = useWidth<HTMLDivElement>(), [at, setAt] = useState<number>(), [held, setHeld] = useState<number>()
  const { laps, grid, stops } = plan, small = width < 440
  const pad = { l: 40, r: 18, t: stops.length ? 60 : 22, b: 30 }, H = (small ? 190 : 270) + pad.t
  const marks = ticks(Math.max(grid, ...stops.map((s) => s.litres)), 3), top = Math.max(marks.at(-1)!, tank && stops.length ? tank : 0)
  const wide = width - pad.l - pad.r
  const x = (lap: number) => pad.l + (lap / laps) * wide, y = (l: number) => H - pad.b - (l / top) * (H - pad.t - pad.b), left = (lap: number) => levelAt(plan, perLap, lap)
  const line = `M${x(0)} ${y(grid)}` + stops.map((s) => `L${x(s.lap)} ${y(left(s.lap))}V${y(left(s.lap) + s.litres)}`).join('') + `L${x(laps)} ${y(left(laps))}`
  const spare = left(laps)
  /** En `style` el navegador lleva la línea de una forma a la otra; donde no sabe (Safari), manda el atributo y cambia de golpe. */
  const shape = (d: string) => ({ d, style: { d: `path("${d}")` } })
  const every = [1, 2, 5, 10, 20, 50, 100].find((n) => laps / n <= Math.max(3, wide / 52)) ?? 200
  const lapAt = (e: PointerEvent) => Math.min(laps, Math.max(0, Math.round(((e.clientX - box.current!.getBoundingClientRect().left - pad.l) / wide) * laps)))
  const key = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget) return
    const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (move) { e.preventDefault(); setAt((i) => Math.min(laps, Math.max(0, (i ?? 0) + move))) }
    if (e.key === 'Escape') setAt(undefined)
  }
  // con muchas paradas los tiradores se pisarían: primero se quedan en el número y luego se quitan
  const room = Math.min(...[0, ...stops.map((s) => s.lap), laps].slice(1).map((lap, i, all) => (i && i < all.length - 1 ? ((lap - all[i - 1]) / laps) * wide : Infinity)))
  const stop = stops.find((s) => s.lap === at)
  return (
    <div class={`stint${held === undefined ? '' : ' moving'}`} ref={box} style={{ height: `${H}px` }} tabIndex={0} role="group" aria-label={`Sales con ${dec(grid)} litros${stops.map((s) => `, paras al acabar la vuelta ${s.lap} y echas ${dec(s.litres)}`).join('')}, y llegas a meta con ${dec(spare)}.`}
      onPointerMove={(e) => { if (held !== undefined && !e.buttons) setHeld(undefined); else if (held === undefined) setAt(lapAt(e)) }} onPointerDown={(e) => setAt(lapAt(e))} onPointerLeave={() => setAt(undefined)} onKeyDown={key} onBlur={() => setAt(undefined)}>
      {width > 0 && (
        <svg width={width} height={H} aria-hidden="true">
          {marks.map((v) => <g key={v} class="rule"><path d={`M${pad.l} ${y(v)}H${width - pad.r}`} /><text x={pad.l - 8} y={y(v) + 5} text-anchor="end">{v}</text></g>)}
          {Array.from({ length: Math.floor(laps / every) + 1 }, (_, i) => i * every).map((n) => <text key={n} class="slide" style={{ translate: `${x(n)}px 0` }} y={H - 6} text-anchor="middle">{n || 'Salida'}</text>)}
          {stops.map((s, i) => <rect key={i} class={`window${held === i ? ' on' : ''}`} x={x(s.from) - 3} y={pad.t} width={x(s.to) - x(s.from) + 6} height={H - pad.t - pad.b} rx="6" />)}
          <g class="run" key={stops.length}>
            <path class="fill" {...shape(`${line}V${y(0)}H${x(0)}Z`)} />
            <path class="spare" {...shape(`M${x(0)} ${y(0)}V${y(spare)}H${x(laps)}V${y(0)}Z`)} />
            <path class="level" {...shape(line)} />
          </g>
          <circle class="end slide" style={{ translate: `${x(laps)}px ${y(spare)}px` }} r="6" />
          {at !== undefined && held === undefined && <g class="cross"><path d={`M${x(at)} ${pad.t}V${H - pad.b}`} /><circle cx={x(at)} cy={y(left(at))} r="5.5" /></g>}
        </svg>
      )}
      {width > 0 && room > 46 && stops.map((s, i) => (
        <button key={i} type="button" class="grip" role="slider" aria-label={`Parada ${i + 1}`} aria-valuemin={s.from} aria-valuemax={s.to} aria-valuenow={s.lap} aria-valuetext={`Al acabar la vuelta ${s.lap}, ${dec(s.litres)} litros`}
          style={{ '--x': `${x(s.lap)}px`, '--drop': `${y(left(s.lap) + s.litres) - 40}px` }}
          onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); setHeld(i); setAt(undefined) }}
          onPointerMove={(e) => { if (held === i && e.buttons) { e.stopPropagation(); const lap = Math.min(s.to, Math.max(s.from, lapAt(e))); if (lap !== s.lap) onMove(i, lap) } }}
          onPointerUp={() => setHeld(undefined)} onPointerCancel={() => setHeld(undefined)}
          onKeyDown={(e) => { const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]; if (by) { e.preventDefault(); onMove(i, Math.min(s.to, Math.max(s.from, s.lap + by))) } }}>
          {held === i ? (room > 104 ? `Vuelta ${s.lap}` : s.lap) : room > 104 ? `+${Math.ceil(s.litres - 1e-9)} L` : Math.ceil(s.litres - 1e-9)}
        </button>
      ))}
      {at !== undefined && held === undefined && width > 0 && (
        <div class="chart-tip" style={{ left: `${Math.min(width - 104, Math.max(104, x(at)))}px`, top: `${pad.t}px` }}>
          <span>{at === 0 ? 'Salida' : at === laps ? 'Meta' : `Al acabar la vuelta ${at}`}</span>
          <b>{dec(left(at))} L</b>
          <small>{stop ? `Paras y echas ${dec(stop.litres)} L` : `Para ${dec(left(at) / perLap)} vueltas más`}</small>
        </div>
      )}
    </div>
  )
}
