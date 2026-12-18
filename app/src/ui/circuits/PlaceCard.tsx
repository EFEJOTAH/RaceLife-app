// La tarjeta de una localización: foto (o trazado), etiquetas y sus datos en filas.
import type { ComponentChildren } from 'preact'
import { countryCodeFromName } from '../../domain/countries'
import { fmtLapTime } from '../../domain/lapTime'
import { CIRCUIT_KIND_LABEL, type Activity, type Circuit, type Vehicle } from '../../domain/types'
import { fmtDate, fmtLength } from '../../lib/format'
import { projectTrace } from '../../lib/trace'
import { Flag } from '../shared/Flag'
import { usePhotoUrl } from '../shared/PhotoThumb'

const icon = (d: string) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={d} /></svg>
)
const FLAG = icon('M5 21V4M5 4h13l-3 4.5 3 4.5H5')
const CLOCK = icon('M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z')
const PIN = icon('M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z')
const RULER = icon('M3 8h18v8H3zM7 8v4M11 8v3M15 8v4M19 8v3')
const DAY = icon('M4 6h16v15H4zM4 10h16M8 3v4M16 3v4')

const Row = ({ ico, children }: { ico: ComponentChildren; children: ComponentChildren }) => <span class="loc-row">{ico}<span>{children}</span></span>
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

interface Props {
  circuit: Circuit
  /** solo las actividades de aquí */
  activities: Activity[]
  vehicles?: Vehicle[]
  onOpen: () => void
}

export function PlaceCard({ circuit, activities, onOpen }: Props) {
  const photo = usePhotoUrl(circuit.imageId)?.url
  const trace = !circuit.imageId && circuit.trace ? projectTrace(circuit.trace, 320, 180) : undefined
  const code = circuit.countryCode ?? countryCodeFromName(circuit.country)

  let best = Infinity
  let laps = 0
  let last = ''
  for (const a of activities) {
    const ms = a.lapTimes?.length ? Math.min(...a.lapTimes) : Infinity
    if (ms < best) best = ms
    laps += a.lapTimes?.length ?? a.laps ?? 0
    if (a.date > last) last = a.date
  }
  const driven = activities.length > 0

  return (
    <button class="loc" onClick={onOpen}>
      <span class="loc-art">
        {photo ? <img src={photo} alt="" /> : trace ? (
          <svg viewBox="0 0 320 180" aria-hidden="true"><path d={trace.d} fill="none" stroke="#fff" stroke-width="4" stroke-linejoin="round" /></svg>
        ) : <span class="loc-noart">{circuit.name}</span>}
        <span class="loc-pills">
          {best < Infinity && <span>{CLOCK}{fmtLapTime(best)}</span>}
          {driven ? <span>{FLAG}{activities.length}</span> : <span>Sin estrenar</span>}
        </span>
        <span class={`loc-corner${driven ? '' : ' new'}`} title={driven ? 'Ya has rodado aquí' : 'Sin estrenar'}>{driven ? '✓' : '★'}</span>
      </span>
      <span class="loc-tags">
        <span class="loc-kind">{CIRCUIT_KIND_LABEL[circuit.kind]}</span>
        {circuit.sim && <span class="loc-sim">{circuit.sim}</span>}
        {(code || circuit.country) && <span>{code && <Flag code={code} />}{circuit.country || code}</span>}
      </span>
      <span class="loc-name">{circuit.name}</span>
      <Row ico={FLAG}>{count(activities.length, 'sesión', 'sesiones')} · {count(laps, 'vuelta', 'vueltas')}</Row>
      <Row ico={CLOCK}>Récord: {best < Infinity ? fmtLapTime(best) : '—'}</Row>
      <Row ico={RULER}>{fmtLength(circuit.lengthKm)}</Row>
      <Row ico={DAY}>Última vez: {last ? fmtDate(last) : '—'}</Row>
      <Row ico={PIN}>{circuit.country || 'Sin país'}</Row>
    </button>
  )
}
