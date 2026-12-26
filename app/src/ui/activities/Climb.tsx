// De la salida a la meta: cada carrera, dónde saliste (aro) y dónde acabaste (ficha). Pulsar una abre su clasificación.
import type { Trip } from '../../domain/results'
import { useWidth } from './useWidth'

const day = (at: number, month: 'short' | 'long') => new Date(at).toLocaleDateString('es-ES', { day: 'numeric', month })
const avg = (list: number[]) => (list.reduce((s, n) => s + n, 0) / list.length).toLocaleString('es-ES', { maximumFractionDigits: 1 })

/** «Sales 4,2º de media y acabas 3,1º.» Solo con carreras de las que se saben las dos cosas. */
export function habit(trips: Trip[]): string {
  const both = trips.filter((t) => t.grid && t.finish)
  if (!both.length) return 'De la salida a la meta'
  return `Sales ${avg(both.map((t) => t.grid!))}º de media y acabas ${avg(both.map((t) => t.finish!))}º.`
}

export function Climb({ trips, onPick }: { trips: Trip[]; onPick: (id: string) => void }) {
  const [box, width] = useWidth<HTMLDivElement>(), H = 300, pad = { l: 36, t: 20, b: 48 }
  // las últimas que quepan
  const shown = trips.slice(-Math.max(3, Math.floor((width - pad.l) / 46))), worst = Math.max(6, ...shown.flatMap((t) => [t.grid ?? 0, t.finish ?? 0]))
  const col = (width - pad.l) / shown.length, x = (i: number) => pad.l + (i + 0.5) * col, y = (p: number) => pad.t + ((p - 1) / (worst - 1)) * (H - pad.t - pad.b)
  const step = worst > 12 ? 5 : worst > 7 ? 2 : 1, rules = Array.from({ length: worst }, (_, i) => i + 1).filter((p) => p === 1 || p === 3 || (p > 3 && p % step === 0))
  return (
    <div class="climb" ref={box} style={{ height: `${H}px` }}>
      {width > 0 && (
        <>
          <svg width={width} height={H} aria-hidden="true">
            <rect class="podium" x={pad.l} y={y(1) - 18} width={width - pad.l} height={y(3) - y(1) + 36} rx="10" />
            {rules.map((p) => <g key={p}><path d={`M${pad.l} ${y(p)}H${width}`} /><text x={pad.l - 10} y={y(p) + 5} text-anchor="end">{p}º</text></g>)}
            {shown.map((t, i) => t.grid && t.finish && t.grid !== t.finish && <path key={t.id} class={t.finish < t.grid ? 'won' : 'lost'} d={`M${x(i)} ${y(t.grid)}V${y(t.finish)}`} />)}
            {shown.map((t, i) => t.grid && <circle key={t.id} cx={x(i)} cy={y(t.grid)} r="7" />)}
          </svg>
          {shown.map((t, i) => (
            <button key={t.id} type="button" style={{ left: `${x(i) - col / 2}px`, width: `${col}px` }} onClick={() => onPick(t.id)}
              aria-label={`${t.track}, ${day(t.at, 'long')}: ${t.grid ? `sales ${t.grid}º y ` : ''}${t.finish ? `acabas ${t.finish}º` : 'abandonas'}`}>
              <span class={`myplace ${t.finish && t.finish <= 3 ? `p${t.finish}` : ''}`} style={{ top: `${y(t.finish ?? worst)}px` }}>{t.finish ?? 'AB'}</span>
              <small>{day(t.at, 'short')}</small>
            </button>
          ))}
        </>
      )}
    </div>
  )
}
