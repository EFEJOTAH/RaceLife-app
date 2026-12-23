// La tarjeta de una localización: foto (o trazado) con el nombre encima, y sus cifras.
import type { ComponentChildren } from 'preact'
import { countryCodeFromName } from '../../domain/countries'
import { bestLap, fmtLapTime } from '../../domain/lapTime'
import { CIRCUIT_KIND_LABEL, type Activity, type Circuit } from '../../domain/types'
import { fmtDate, fmtLength } from '../../lib/format'
import { projectTrace } from '../../lib/trace'
import { Flag } from '../shared/Flag'
import { usePhotoUrl } from '../shared/PhotoThumb'

const Fact = ({ name, children }: { name: string; children: ComponentChildren }) => <span><small>{name}</small><b>{children}</b></span>

interface Props {
  circuit: Circuit
  /** solo las actividades de aquí */
  activities: Activity[]
  onOpen: (card: Element) => void
}

export function PlaceCard({ circuit, activities, onOpen }: Props) {
  const photo = usePhotoUrl(circuit.imageId)?.url
  const trace = !circuit.imageId && circuit.trace ? projectTrace(circuit.trace, 320, 180) : undefined
  const code = circuit.countryCode ?? countryCodeFromName(circuit.country)

  let best = Infinity
  let laps = 0
  let last = ''
  for (const a of activities) {
    const ms = bestLap(a.lapTimes) ?? Infinity
    if (ms < best) best = ms
    laps += a.lapTimes?.length ?? a.laps ?? 0
    if (a.date > last) last = a.date
  }

  return (
    <button class="loc" onClick={(e) => onOpen(e.currentTarget)}>
      <span class="loc-art">
        {photo ? <img src={photo} alt="" /> : trace && (
          <svg viewBox="0 0 320 180" aria-hidden="true"><path d={trace.d} fill="none" stroke-width="4" stroke-linejoin="round" /></svg>
        )}
        {(code || circuit.country) && <span class="loc-land">{code && <Flag code={code} />}{circuit.country || code}</span>}
        {activities.length === 0 && <span class="loc-new">Sin estrenar</span>}
        <span class="loc-name">{circuit.name}</span>
      </span>
      <span class="loc-info">
        <span class="loc-tags">
          <span>{CIRCUIT_KIND_LABEL[circuit.kind]}</span>
          {circuit.sim && <span>{circuit.sim}</span>}
        </span>
        <span class="loc-facts">
          <Fact name="Récord">{best < Infinity ? fmtLapTime(best) : '—'}</Fact>
          <Fact name="Sesiones">{activities.length}</Fact>
          <Fact name="Vueltas">{laps}</Fact>
          <Fact name="Última vez">{last ? fmtDate(last) : '—'}</Fact>
          <Fact name="Longitud">{fmtLength(circuit.lengthKm)}</Fact>
        </span>
      </span>
    </button>
  )
}
