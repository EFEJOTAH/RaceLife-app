// Camiones (ETS2 y ATS): el menú de arriba, la conexión con el juego y la pantalla elegida.
import { useEffect, useMemo, useState } from 'preact/hooks'
import { telemetryAvailable } from '../../telemetry/bridge'
import { DEMOS, demoList, demoLive } from '../../truck/demo'
import { toLatLon } from '../../truck/gameMap'
import type { Delivery } from '../../truck/logbook'
import { getPrefs, listDeliveries, subscribeTruck, truckState, type Prefs } from '../../truck/store'
import { speed } from '../../truck/units'
import { SYNC_GAMES } from '../../telemetry/sync'
import { isoDay } from '../../lib/format'
import { enter, leave } from '../../lib/morph'
import { useLive } from '../session/useLive'
import { useSync } from '../shared/SyncGuide'
import { Dashboard } from './Dashboard'
import { Detail } from './Detail'
import { Drivers } from './Drivers'
import { Logbook } from './Logbook'
import { Search } from './Search'
import { Tracking } from './Tracking'
import { TruckIcon } from './TruckIcon'
import { TruckSettingsTab } from './TruckSettings'
import { TruckStats } from './TruckStats'
import type { View } from './truckShared'

/** Los apartados, en orden. La clave es también el nombre de su icono. */
const TABS = [
  ['dashboard', 'Panel'], ['ruta', 'Seguimiento'], ['camioneros', 'Camioneros'], ['envios', 'Envíos'],
  ['bitacora', 'Bitácora'], ['stats', 'Estadísticas'], ['ajustes', 'Ajustes'],
] as const
type Tab = (typeof TABS)[number][0]

/** ATS está anunciado pero todavía no se puede elegir. */
const game = 'ETS2'
const SYNC = SYNC_GAMES.find((g) => g.name === 'Euro Truck Simulator 2')!

export function Trucks() {
  const list = useLive(listDeliveries)
  const prefs = useLive(getPrefs)
  return (
    <section class="trucks">
      {/* las pantallas esperan a tus ajustes: así los filtros salen con lo que tienes elegido */}
      {list && prefs ? <Screens list={list} prefs={prefs} /> : <h1>Camiones</h1>}
    </section>
  )
}

function useTruck() {
  const [live, setLive] = useState(truckState)
  useEffect(() => subscribeTruck(setLive), [])
  return live
}

function Screens({ list, prefs }: { list: Delivery[]; prefs: Prefs }) {
  const real = useTruck()
  const [tab, setTab] = useState<Tab>(real.job && real.game === game ? 'ruta' : 'dashboard')
  const [demo, setDemo] = useState<number>()
  const [open, setOpen] = useState<string>()
  const sync = useSync()

  const example = demo === undefined ? undefined : DEMOS[demo]
  const live = useMemo(() => (demo === undefined ? real : demoLive(demo)), [demo, real])
  const today = isoDay()
  const rows = useMemo(() => (example ? demoList(today) : list).filter((d) => d.game === game), [list, example, today])
  const sample = live.game === game ? live.sample : undefined
  const last = rows.find((d) => !d.free)
  const view: View = {
    game, demo: !!example, sample, last, units: prefs.units,
    job: sample?.job ? live.job : undefined,
    truck: sample ? `${sample.brand} ${sample.model}`.trim() : last?.truck ?? '',
  }
  // la entrega abierta tapa el apartado; al borrarla se vuelve solo
  const selected = list.find((d) => d.id === open)
  const show = (id: string) => void enter(() => setOpen(id))
  const go = (t: Tab) => { setTab(t); setOpen(undefined) }

  return (
    <div class="td-shell">
      {sync.dialog}
      <header class="tk-head">
        <h1>Camiones</h1>
        <div class="tk-games" role="group" aria-label="Juego">
          <button type="button" aria-pressed="true">ETS2</button>
          <button type="button" disabled aria-label="ATS, próximamente">ATS<span class="tk-soon" aria-hidden="true">Próximamente</span></button>
        </div>
        <div class="tk-link">
          <p class={sample ? 'on' : ''}>{example ? 'Datos de ejemplo' : sample ? `En directo, ${speed(sample.kmh, prefs.units)}` : 'Juego cerrado'}</p>
          {demo !== undefined ? (
            <>
              <button type="button" onClick={() => setDemo((demo + 1) % DEMOS.length)}>Otro camión</button>
              <button type="button" onClick={() => setDemo(undefined)}>Salir del ejemplo</button>
            </>
          ) : !sample && <button type="button" onClick={() => { setDemo(0); setOpen(undefined) }}>Ver un ejemplo</button>}
          {!example && telemetryAvailable() && <button type="button" class="primary" disabled={sync.busy} onClick={() => void sync.run(SYNC)}>{sync.busy ? 'Conectando…' : 'Conectar telemetría'}</button>}
        </div>
      </header>
      <nav class="tk-tabs" aria-label="Apartados de camiones">
        {TABS.filter(([key]) => key !== 'camioneros' || window.petrolTruck).map(([key, label]) => (
          <button key={key} type="button" aria-current={key === tab ? 'page' : undefined} onClick={() => go(key)}><i aria-hidden="true"><TruckIcon name={key} /></i>{label}</button>
        ))}
      </nav>
      {!sync.busy && sync.result && <p class={`notice${sync.result.ok ? '' : ' bad'}`} role="status">{sync.result.text}</p>}

      {selected && <Detail key={selected.id} d={selected} prefs={prefs} close={() => void leave(() => setOpen(undefined))} />}
      {/* se esconde, no se quita: al volver del detalle el mes, los filtros y la búsqueda siguen puestos */}
      <div hidden={!!selected}>
        {tab === 'ruta' || tab === 'camioneros' ? (
          <div class="td">
            {tab === 'ruta' ? <Tracking view={view} at={example ? example.at : sample && toLatLon(game, sample.x, sample.z)} />
              : <Drivers game={game} units={prefs.units} />}
          </div>
        ) : (
          <div class="tk-page" key={tab}>
            {tab === 'dashboard' ? <Dashboard rows={rows} view={view} today={today} open={show} follow={() => go('ruta')} all={() => go('envios')} />
              : tab === 'envios' ? <Search list={list} prefs={prefs} open={show} />
              : tab === 'bitacora' ? <Logbook list={list} prefs={prefs} open={show} />
              : tab === 'stats' ? <TruckStats list={list} prefs={prefs} />
              : <TruckSettingsTab prefs={prefs} />}
          </div>
        )}
      </div>
    </div>
  )
}
