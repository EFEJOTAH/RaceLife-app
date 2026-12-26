import { useRef, useState } from 'preact/hooks'
import { backupDue } from '../../backup/due'
import { getMeta, listActivities, listAllLapTraces, listCircuits, listResults, listVehicles } from '../../db/repo'
import { bestLap, fmtLapTime } from '../../domain/lapTime'
import { byMode } from '../../domain/mode'
import { missingNote, mostUsedVehicle, totals } from '../../domain/stats'
import { topSpeedKmh } from '../../domain/speed'
import { isRallyCar, stageCircuitIds, stageCount } from '../../domain/stages'
import { vehicleNamer } from '../../domain/vehicleName'
import { fmtDate, fmtDuration, fmtKm } from '../../lib/format'
import { enter, leave } from '../../lib/morph'
import { ActivityForm } from '../activities/ActivityForm'
import { Career } from './Career'
import { Fortnight, HomeDash } from './HomeDash'
import { getMode } from '../shared/mode'
import { menuGroups, ModeSwitch } from '../shared/nav'
import { ICONS } from '../shared/icons'
import { useLive } from '../session/useLive'

/** Inicio: el menú pintado a brocha, tu pase colgado y el papel de la última sesión; debajo, tus números. */
export function Home() {
  const allVehicles = useLive(listVehicles)
  const allActivities = useLive(listActivities)
  const allCircuits = useLive(listCircuits)
  const traces = useLive(listAllLapTraces)
  const results = useLive(listResults)
  const meta = useLive(async () => ({ at: await getMeta<number>('lastBackupAt') }))
  const [logging, setLogging] = useState(false)
  // tras cambiar de modo las tiras ya no repiten su entrada (solo lo harían las nuevas o las que se mueven)
  const [startMode] = useState(getMode)
  const swapped = useRef(false)
  swapped.current ||= getMode() !== startMode

  if (!allVehicles || !allActivities || !meta || !allCircuits || !traces || !results) return null
  if (logging) {
    const done = () => void leave(() => setLogging(false))
    return <ActivityForm onSaved={done} onCancel={done} />
  }

  // real y virtual nunca se mezclan: todo lo de aquí es del modo elegido en el menú
  const type = getMode()
  const { vehicles, activities, circuits } = byMode(type, allVehicles, allActivities, allCircuits)
  const all = totals(activities)
  const note = missingNote(all)

  const sorted = [...activities].sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt)
  const recent = sorted.slice(0, 5)
  const last = sorted[0]
  const name = vehicleNamer(vehicles)

  // coche principal: el que más has rodado, como en tu tarjeta de piloto; sin ninguna, el primero del garaje
  const used = mostUsedVehicle(activities, vehicles)
  const main = used?.vehicle ?? vehicles[0]
  const mainKm = used?.km ?? 0
  const mainActs = main ? activities.filter((a) => a.vehicleId === main.id) : []
  const mainLaps = mainActs.flatMap((a) => a.lapTimes ?? [])
  const mainTop = main ? topSpeedKmh(main.id, mainActs, traces) : undefined

  const lastCircuit = last && circuits.find((c) => c.id === last.circuitId)

  let row = 0 // las brochadas se dan una detrás de otra

  return (
    <section class="gh">
      <h1 class="only-sr">Inicio</h1>

      <div class="gh-stage">
        <nav class={`gh-menu${swapped.current ? ' still' : ''}`} aria-label="Secciones">
          {/* aquí no hay menú lateral: el nombre y el interruptor van encima de la lista */}
          <div class="gh-head">
            <span class="brand">RaceLife</span>
            <ModeSwitch mode={type} />
          </div>
          {menuGroups(type).map((g) => (
            <div key={g.label} class="gh-group" role="group" aria-label={g.label || undefined}>
              {g.label && <h2>{g.label}</h2>}
              {g.items.map(({ key, label }) => (
                <a class="gh-tile" key={key} href={`#/${key}`} style={{ '--row': row++ } as Record<string, number>}>{ICONS[key]}<b>{label}</b></a>
              ))}
            </div>
          ))}
        </nav>

        <Career
          activities={activities}
          circuits={circuits}
          traces={traces}
          results={type === 'virtual' ? results : []}
          type={type}
          car={main && {
            vehicle: main,
            km: mainKm,
            countLabel: isRallyCar(main) ? 'Etapas' : 'Vueltas',
            count: isRallyCar(main) ? stageCount(mainActs, stageCircuitIds(circuits)) : mainLaps.length,
            topKmh: mainTop,
          }}
        />

        <div class="gh-side">
          {backupDue(meta.at, allVehicles.length + allActivities.length > 0) && (
            <p class="notice" role="status">
              Hace tiempo que no haces una copia de seguridad. <a href="#/ajustes">Hacer copia ahora</a>
            </p>
          )}
          {note && <p class="notice" role="status">Hay actividades con datos incompletos ({note}); esas cifras no cuentan en los totales.</p>}
          <div>
            <div class="gh-slip-wrap">
              <div class="gh-slip">
                <h2>Última sesión</h2>
                {last ? (
                  <>
                    <h3>{lastCircuit?.name ?? name(last.vehicleId)}</h3>
                    <p>{lastCircuit ? `${name(last.vehicleId)}, ` : ''}{fmtDate(last.date)}</p>
                    <dl>
                      {!!last.lapTimes?.length && <div class="best"><dt>Mejor vuelta</dt><dd>{fmtLapTime(bestLap(last.lapTimes)!)}</dd></div>}
                      <div><dt>Distancia</dt><dd>{last.distanceKm === undefined ? '—' : fmtKm(last.distanceKm)}</dd></div>
                      <div><dt>Duración</dt><dd>{fmtDuration(last.durationMin)}</dd></div>
                    </dl>
                  </>
                ) : (
                  <p>Aún no hay sesiones. Con la app de Windows se guardan solas al correr en un simulador.</p>
                )}
              </div>
            </div>
            <div class="gh-do">
              <button type="button" class="primary" onClick={() => void enter(() => setLogging(true))}>Registrar actividad</button>
              {last && <a class="button" href="#/telemetria">Analizar mis vueltas</a>}
            </div>
          </div>
          <Fortnight activities={activities} />
        </div>
      </div>

      <HomeDash vehicles={vehicles} activities={activities} circuits={circuits}>
        <section class="panel hd-list">
          <h2>Últimas actividades</h2>
          {recent.length === 0 ? (
            <p class="muted">Aún no hay actividades.</p>
          ) : (
            <ul class="gh-list">
              {recent.map((a) => (
                <li key={a.id}>
                  <b>{name(a.vehicleId)}<small>{fmtDate(a.date)}</small></b>
                  <span>{a.distanceKm === undefined ? '—' : fmtKm(a.distanceKm)}</span>
                  <span>{fmtDuration(a.durationMin)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </HomeDash>
    </section>
  )
}
