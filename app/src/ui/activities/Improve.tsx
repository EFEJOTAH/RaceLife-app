// Dónde mejoras: cada circuito con cada coche y lo que has bajado. El elegido se abre con su récord cayendo día a día.
import { useState } from 'preact/hooks'
import type { Progress } from '../../domain/period'
import type { Circuit } from '../../domain/types'
import { fmtLapTime } from '../../domain/lapTime'
import { dec, fmtDate } from '../../lib/format'
import { projectTrace } from '../../lib/trace'
import { Flag } from '../shared/Flag'
import { useWidth } from './useWidth'

const Outline = ({ circuit, w, h }: { circuit: Circuit; w: number; h: number }) => {
  const p = circuit.trace && projectTrace(circuit.trace, w, h, w > 100 ? 14 : 5)
  return <svg class="outline" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">{p && <path d={p.d} />}</svg>
}
const Gain = ({ ms }: { ms: number }) => (ms > 0 ? <b class="gain up">−{dec(ms / 1000, 3)} s</b> : <b class="gain">{ms ? `a ${dec(-ms / 1000, 3)} s` : 'igualado'}</b>)

/** Cada punto, la mejor vuelta de un día; la línea, tu récord hasta entonces. Hacia abajo es más rápido. */
function Falling({ days }: { days: Progress['days'] }) {
  const [box, width] = useWidth<HTMLDivElement>(), [at, setAt] = useState<number>(), H = 170
  const slow = Math.max(...days.map((d) => d.ms)), fast = Math.min(...days.map((d) => d.ms)), span = slow - fast || 1
  const x = (i: number) => 8 + (i / (days.length - 1)) * (width - 16), y = (ms: number) => 26 + ((slow - ms) / span) * (H - 62)
  let best = Infinity
  const line = days.map(({ ms }, i) => `${i ? 'L' : 'M'}${x(i)} ${y((best = Math.min(best, ms)))}`).join('')
  const shown = days[at ?? days.findIndex((d) => d.ms === fast)]
  const pick = (e: PointerEvent) => setAt(Math.min(days.length - 1, Math.max(0, Math.round(((e.clientX - (e.currentTarget as Element).getBoundingClientRect().left - 8) / (width - 16)) * (days.length - 1)))))
  return (
    <div class="falling" ref={box} style={{ height: `${H}px` }} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setAt(undefined)}>
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label={`De ${fmtLapTime(days[0].ms)} el ${fmtDate(days[0].date)} a ${fmtLapTime(fast)}`}>
          <path class="under" d={`${line}V${H - 24}H${x(0)}Z`} /><path class="record" d={line} />
          {days.map((d, i) => <circle key={d.date} class={d === shown ? 'on' : ''} cx={x(i)} cy={y(d.ms)} r={d === shown ? 6 : 4} />)}
          <text x={Math.min(width - 62, Math.max(62, x(days.indexOf(shown))))} y={y(shown.ms) + 24} text-anchor="middle"><tspan>{fmtLapTime(shown.ms)}</tspan><tspan dx="7">{fmtDate(shown.date).slice(0, 5)}</tspan></text>
        </svg>
      )}
    </div>
  )
}

export function Improve({ list, circuits, name }: { list: Progress[]; circuits: Map<string, Circuit>; name: (vehicleId: string) => string }) {
  const [open, setOpen] = useState<string>(), [all, setAll] = useState(false)
  const lead = list.find((p) => p.key === open) ?? list[0], track = circuits.get(lead.circuitId)!
  return (
    <>
      <div class="lead-track">
        <Outline circuit={track} w={220} h={150} />
        <div><h3><Flag code={track.countryCode ?? track.country} />{track.name}</h3><p>{name(lead.vehicleId)}</p><strong>{fmtLapTime(lead.best)}</strong><Gain ms={lead.gain} /></div>
      </div>
      <Falling key={lead.key} days={lead.days} />
      <ul class="rank">
        {list.filter((p) => p !== lead).slice(0, all ? undefined : 5).map((p) => {
          const c = circuits.get(p.circuitId)!
          return <li key={p.key}><button type="button" onClick={() => setOpen(p.key)}><Outline circuit={c} w={56} h={40} /><span>{c.name}<small>{name(p.vehicleId)}</small></span><em>{fmtLapTime(p.best)}<Gain ms={p.gain} /></em></button></li>
        })}
      </ul>
      {list.length > 6 && !all && <button type="button" class="more" onClick={() => setAll(true)}>Ver los {list.length}</button>}
    </>
  )
}
