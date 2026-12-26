// Tus días al volante, un cuadro por día: cuanto más vivo, más rodaste. Pulsar uno lleva a su semana.
import { useEffect, useMemo, useState } from 'preact/hooks'
import { addDays, daysOf, inPeriod, type Period } from '../../domain/period'
import { bucketKey } from '../../domain/stats'
import { useWidth } from './useWidth'

const LEFT = 24, TOP = 20
const say = (iso: string, opts: Intl.DateTimeFormatOptions) => new Date(`${iso}T12:00`).toLocaleDateString('es-ES', opts)

export function YearMap({ until, today, period, values, show, note, onPick }: {
  until: string; today: string; period: Period; values: Map<string, number>; show: (n: number) => string; note: (date: string) => string; onPick: (date: string) => void
}) {
  const [box, width] = useWidth<HTMLDivElement>(), [at, setAt] = useState<string>()
  const start = addDays(bucketKey(until, 'week'), -52 * 7), days = daysOf({ span: 'range', from: start, to: until }).filter((d) => d <= today)
  const cell = Math.min(27, Math.max(15, (width - LEFT) / 53)), max = Math.max(...days.map((d) => values.get(d) ?? 0), 0.001), on = inPeriod(period)
  useEffect(() => { if (box.current) box.current.scrollLeft = box.current.scrollWidth }, [width, until])
  // al pasar el ratón solo cambia el texto de arriba: los 365 cuadros no se vuelven a dibujar
  const cells = useMemo(() => days.map((d, i) => {
    const v = values.get(d) ?? 0, w = Math.floor(i / 7)
    return (
      <g key={d}>
        {d.endsWith('-01') && w < 52 && <text x={LEFT + (w + (i % 7 ? 1 : 0)) * cell} y="12">{say(d, { month: 'short' })}</text>}
        <rect data-day={d} class={on({ date: d }) ? 'on' : ''} x={LEFT + w * cell + 1} y={TOP + (i % 7) * cell + 1} width={cell - 2.5} height={cell - 2.5} rx={cell / 6} style={v ? { '--heat': `${Math.round(30 + 70 * Math.sqrt(v / max))}%` } : undefined} />
      </g>
    )
  }), [values, period, until, today, cell])
  const dayAt = (e: Event) => (e.target as Element).getAttribute('data-day') ?? undefined
  return (
    <div class="year-map">
      <p class="readout" aria-live="polite">{at ? <><b>{values.get(at) ? show(values.get(at)!) : 'Sin rodar'}</b>{say(at, { weekday: 'long', day: 'numeric', month: 'long' })}{note(at) && `, ${note(at)}`}</> : 'Elige un día para ver su semana.'}</p>
      <div class="scroll" ref={box}>
        {width > 0 && (
          <svg width={LEFT + 53 * cell} height={TOP + 7 * cell} role="img" aria-label={`Los últimos doce meses: ${days.filter((d) => values.get(d)).length} días al volante`} onPointerOver={(e) => setAt(dayAt(e))} onPointerLeave={() => setAt(undefined)} onClick={(e) => { const d = dayAt(e); if (d) onPick(d) }}>
            {['L', 'X', 'V'].map((d, i) => <text key={d} x="0" y={TOP + (i * 2 + 0.68) * cell}>{d}</text>)}
            {cells}
          </svg>
        )}
      </div>
    </div>
  )
}
