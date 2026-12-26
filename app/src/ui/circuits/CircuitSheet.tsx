// La ficha de una localización: tus sesiones allí, su imagen y su mapa, y todos los tiempos.
import { useMemo, useState } from 'preact/hooks'
import { deleteCircuit, listActivities, listCircuits, listVehicles, setCircuitImage } from '../../db/repo'
import { circuitReport } from '../../domain/circuitStats'
import { countryCodeFromName } from '../../domain/countries'
import { bestLap, fmtLapTime } from '../../domain/lapTime'
import { vehicleNamer } from '../../domain/vehicleName'
import { CIRCUIT_KIND_LABEL, ownNote, type Activity, type Circuit } from '../../domain/types'
import { fmtDuration, fmtKm, fmtLength } from '../../lib/format'
import { Flag } from '../shared/Flag'
import { getMode } from '../shared/mode'
import { useLive } from '../session/useLive'
import { BeforeRace } from './BeforeRace'
import { CircuitPicture } from './CircuitPicture'
import { CircuitTimes } from './CircuitTimes'
import { MapFinder } from './MapFinder'

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

function Sessions({ sessions, name }: { sessions: Activity[]; name: (vehicleId: string) => string }) {
  return (
    <section class="sheet outings">
      <h2>Tus tandas aquí</h2>
      {sessions.length === 0 ? <p class="empty-state">Aún no has rodado aquí.</p> : (
        <ol>
          {sessions.map((a) => {
            const [y, m, d] = a.date.split('-')
            const best = bestLap(a.lapTimes)
            return (
              <li key={a.id}>
                <time dateTime={a.date}><b>{Number(d)}</b>{MONTHS[Number(m) - 1]} {y}</time>
                <h3>{name(a.vehicleId)}</h3>
                <span class="best">{best === undefined ? '' : fmtLapTime(best)}</span>
                <p>{[a.laps !== undefined && `${a.laps} ${a.laps === 1 ? 'vuelta' : 'vueltas'}`, a.distanceKm !== undefined && fmtKm(a.distanceKm), fmtDuration(a.durationMin), ownNote(a)].filter(Boolean).join(', ')}</p>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

interface Props {
  circuit: Circuit
  onBack: () => void
  onEdit: () => void
  onLog: () => void
}

export function CircuitSheet({ circuit, onBack, onEdit, onLog }: Props) {
  const allActivities = useLive(listActivities)
  const vehicles = useLive(listVehicles)
  const circuits = useLive(listCircuits)
  const mode = getMode()
  const [finding, setFinding] = useState(false)

  // solo lo del modo elegido en el menú
  const activities = useMemo(() => {
    if (!vehicles || !allActivities) return undefined
    const mine = new Set(vehicles.filter((v) => v.type === mode).map((v) => v.id))
    return allActivities.filter((a) => mine.has(a.vehicleId))
  }, [mode, vehicles, allActivities])
  const report = useMemo(() => activities && vehicles && circuitReport(circuit.id, activities, vehicles), [circuit.id, activities, vehicles])
  if (!activities || !vehicles || !report) return null

  // el guardado, no el que llegó al abrir la ficha: así se ve en cuanto cambia
  const live = circuits?.find((c) => c.id === circuit.id) ?? circuit

  // «Buscar mapa» ocupa la pantalla: un circuito con mapa no hace ninguna petición al abrir la ficha
  if (finding) {
    const before = JSON.stringify(circuit.trace)
    const done = async () => {
      // un mapa nuevo sustituye a la foto que hubiera
      const now = (await listCircuits()).find((c) => c.id === circuit.id)
      if (now?.imageId && JSON.stringify(now.trace) !== before) await setCircuitImage(circuit.id, null)
      setFinding(false)
    }
    return <MapFinder circuit={circuit} onDone={done} />
  }

  const sessions = activities.filter((a) => a.circuitId === circuit.id).sort((a, b) => b.date.localeCompare(a.date))
  const name = vehicleNamer(vehicles)
  const flagCode = live.countryCode ?? countryCodeFromName(live.country)
  const remove = async () => {
    // las del otro modo también se quedan sin circuito: se cuentan todas
    const used = allActivities!.filter((a) => a.circuitId === circuit.id).length
    if (!confirm(`¿Borrar «${circuit.name}»? ${used} actividades quedarán sin circuito; se conservan sus tiempos. No se puede deshacer.`)) return
    await deleteCircuit(circuit.id)
    onBack()
  }

  return (
    <section>
      <button type="button" class="back-btn" onClick={onBack}>← Volver a Localizaciones</button>
      <header class="track-head">
        <div>
          <h1>{live.name}</h1>
          <p class="track-facts">
            {flagCode && <Flag code={flagCode} />}
            {[live.country, CIRCUIT_KIND_LABEL[live.kind], live.lengthKm && fmtLength(live.lengthKm), live.sim].filter(Boolean).map((t) => <span key={t}>{t}</span>)}
          </p>
          {live.notes && <p class="track-note">{live.notes}</p>}
        </div>
        <div class="actions">
          <button class="danger" onClick={remove}>Borrar</button>
          <button onClick={onEdit}>Editar</button>
          <button class="primary" onClick={onLog}>Registrar sesión</button>
        </div>
      </header>
      {live.kind === 'circuit' && <BeforeRace sessions={sessions} name={name} />}
      <div class="track-cols">
        <div class="track-shot"><CircuitPicture circuit={live} onFindMap={() => setFinding(true)} /></div>
        <Sessions sessions={sessions} name={name} />
      </div>
      <CircuitTimes circuitId={live.id} report={report} type={mode} activities={activities} name={name} />
    </section>
  )
}
