import { Fragment } from 'preact'
import { useRef, useState } from 'preact/hooks'
import { backupDue } from '../../backup/due'
import { getMeta, listActivities, listAllLapTraces, listCircuits, listVehicles } from '../../db/repo'
import { fmtLapTime } from '../../domain/lapTime'
import { byMode, sectionInMode } from '../../domain/mode'
import { missingNote, mostUsedVehicle, totals } from '../../domain/stats'
import { topSpeedKmh } from '../../domain/speed'
import { isRallyCar, stageCircuitIds, stageCount } from '../../domain/stages'
import { fmtDate, fmtDuration, fmtKm } from '../../lib/format'
import { ActivityForm } from '../activities/ActivityForm'
import { Career } from './Career'
import { HomeDash } from './HomeDash'
import { getMode } from '../shared/mode'
import { ModeSwitch, ROUTES, TOOLS, type Route } from '../shared/nav'
import { ICONS } from './SectionTiles'
import { useLive } from '../session/useLive'

/** Inicio de app de carreras: arriba tu muro de boxes (piloto, coche principal y última sesión), debajo el cuadro de mandos y el menú. */
export function Home() {
  const allVehicles = useLive(listVehicles)
  const allActivities = useLive(listActivities)
  const allCircuits = useLive(listCircuits)
  const traces = useLive(listAllLapTraces)
  const meta = useLive(async () => ({ at: await getMeta<number>('lastBackupAt') }))
  const [toolsOpen, setToolsOpen] = useState(true)
  const [logging, setLogging] = useState(false)
  // tras cambiar de modo las tiras ya no repiten su entrada (solo lo harían las nuevas o las que se mueven)
  const [startMode] = useState(getMode)
  const swapped = useRef(false)
  swapped.current ||= getMode() !== startMode

  if (!allVehicles || !allActivities || !meta || !allCircuits || !traces) return null
  if (logging) {
    const done = () => setLogging(false)
    return <ActivityForm onSaved={done} onCancel={done} />
  }

  // real y virtual nunca se mezclan: todo lo de aquí es del modo elegido en el menú
  const type = getMode()
  const { vehicles, activities, circuits } = byMode(type, allVehicles, allActivities, allCircuits)
  const note = missingNote(totals(activities))
  const all = totals(activities)

  const sorted = [...activities].sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt)
  const recent = sorted.slice(0, 4)
  const last = sorted[0]
  const name = (id: string) => {
    const v = vehicles.find((x) => x.id === id)
    return v ? `${v.make} ${v.model}` : 'Vehículo desconocido'
  }

  // coche principal: el que más has usado (o el primero del garaje)
  // el más usado = el de más actividades (a igualdad, más kilómetros), del tipo elegido arriba (real o virtual), igual que en tu tarjeta de piloto
  const used = mostUsedVehicle(activities, vehicles)
  const main = used?.vehicle ?? vehicles[0]
  const mainKm = used?.km ?? 0
  const mainActs = main ? activities.filter((a) => a.vehicleId === main.id) : []
  const mainLaps = mainActs.flatMap((a) => a.lapTimes ?? [])
  const mainTop = main ? topSpeedKmh(main.id, mainActs, traces) : undefined

  // última sesión con tiempos
  const lastLapAct = sorted.find((a) => a.lapTimes?.length)
  const lastCircuit = lastLapAct ? circuits.find((c) => c.id === lastLapAct.circuitId) : undefined

  // el orden y los nombres salen de ROUTES, como en los demás menús
  const subs: Partial<Record<Route, string>> = {
    garaje: `${vehicles.length} ${vehicles.length === 1 ? 'coche' : 'coches'}`,
    circuitos: `${circuits.length} guardadas`,
    sesion: 'Tiempos y rachas',
    actividades: `${activities.length} registradas`,
    estadisticas: fmtKm(all.km),
    crono: 'Vueltas con tu coche real',
    camiones: 'Libro de ruta ETS2 y ATS',
    ajustes: 'Colores y copias',
  }

  return (
    <section class="gh">
      {/* sin rótulo a la vista (repetía «Tu gira XP»), pero la pantalla conserva su título para lectores de pantalla */}
      <h1 class="only-sr">Inicio</h1>

      <div class="mm">
        <nav class={`gh-menu${swapped.current ? ' still' : ''}`} aria-label="Secciones">
          {/* aquí no hay menú lateral: el nombre y el interruptor van encima de la lista */}
          <div class="gh-head">
            <span class="brand">RaceLife</span>
            <ModeSwitch mode={type} />
          </div>
          {ROUTES.filter(([key]) => key !== 'inicio' && sectionInMode(key, type)).map(([key, label], i) =>
            key === 'herramientas' ? (
              <Fragment key={key}>
                <button type="button" class="gh-tile nav-group" aria-expanded={toolsOpen} style={{ '--i': i } as Record<string, number>} onClick={() => setToolsOpen(!toolsOpen)}>
                  <span class="gh-icon">{ICONS[key]}</span>
                  <b>{label}</b>
                </button>
                {toolsOpen &&
                  TOOLS.filter((t) => sectionInMode(t.slug, type)).map((t) => (
                    <a class="gh-tile sub" key={t.slug} href={`#/herramientas/${t.slug}`} style={{ '--i': i } as Record<string, number>}>
                      <span class="gh-icon">{t.icon}</span>
                      <b>{t.label}</b>
                    </a>
                  ))}
              </Fragment>
            ) : (
              <a class="gh-tile" key={key} href={`#/${key}`} style={{ '--i': i } as Record<string, number>}>
                <span class="gh-icon">{ICONS[key]}</span>
                <b>{label}</b>
                <small>{subs[key]}</small>
              </a>
            ),
          )}
        </nav>

        <Career
          activities={activities}
          circuits={circuits}
          traces={traces}
          type={type}
          car={main && {
            vehicle: main,
            km: mainKm,
            countLabel: isRallyCar(main) ? 'Etapas' : 'Vueltas',
            count: isRallyCar(main) ? stageCount(mainActs, stageCircuitIds(circuits)) : mainLaps.length,
            topKmh: mainTop,
          }}
        />
      </div>

      <div class="gh-hero">
        <div class="gh-session">
          <span class="gh-tag">Última sesión</span>
          {last ? (
            <>
              <h3>{lastCircuit?.name ?? name(last.vehicleId)}</h3>
              <p class="gh-sub">{name(last.vehicleId)} · {fmtDate(last.date)}</p>
              <dl>
                <div><dt>Distancia</dt><dd>{last.distanceKm === undefined ? '—' : fmtKm(last.distanceKm)}</dd></div>
                <div><dt>Duración</dt><dd>{fmtDuration(last.durationMin)}</dd></div>
                {lastLapAct?.lapTimes && <div class="best"><dt>Mejor vuelta</dt><dd>{fmtLapTime(Math.min(...lastLapAct.lapTimes))}</dd></div>}
              </dl>
              <a class="gh-link" href="#/herramientas/telemetria">Analizar mis vueltas →</a>
            </>
          ) : (
            <p class="muted">Aún no hay sesiones. Con la app de Windows se guardan solas al correr en un simulador.</p>
          )}
          <button class="primary gh-reg" onClick={() => setLogging(true)}>Registrar actividad</button>
        </div>
      </div>

      {backupDue(meta.at, allVehicles.length + allActivities.length > 0) && (
        <p class="notice" role="status">
          Hace tiempo que no haces una copia de seguridad. <a href="#/ajustes">Hacer copia ahora</a>
        </p>
      )}
      {note && <p class="notice" role="status">Hay actividades con datos incompletos ({note}); esas cifras no cuentan en los totales.</p>}

      <HomeDash vehicles={vehicles} activities={activities} circuits={circuits} />

      <div class="gh-recent">
        <h2 class="gh-h">Últimas actividades</h2>
        {recent.length === 0 ? (
          <p class="empty-state">Aún no hay actividades.</p>
        ) : (
          <ul class="gh-list">
            {recent.map((a) => (
              <li key={a.id}>
                <span class="gh-when">{fmtDate(a.date)}</span>
                <b>{name(a.vehicleId)}</b>
                <span>{a.distanceKm === undefined ? '—' : fmtKm(a.distanceKm)}</span>
                <span>{fmtDuration(a.durationMin)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
