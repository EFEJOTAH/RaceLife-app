import type { ComponentType } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { reclassifyCircuits } from './db/repo'
import { morph } from './lib/morph'
import { startLanHost } from './sync/lan'
import { startTelemetry } from './telemetry/bridge'
import { Home } from './ui/home/Home'
import { Welcome } from './ui/home/Welcome'
import { Backdrop } from './ui/shared/Backdrop'
import { useMode } from './ui/shared/mode'
import { currentRoute, SideMenu, type Route } from './ui/shared/nav'
import { startTour, Tour } from './ui/tour/Tour'

/** Cada pantalla se carga la primera vez que se abre; Inicio va con la app para que arranque ya pintada. */
const LOAD: Record<Exclude<Route, 'inicio'>, () => Promise<ComponentType>> = {
  garaje: () => import('./ui/garage/Garage').then((m) => m.Garage),
  circuitos: () => import('./ui/circuits/Circuits').then((m) => m.Circuits),
  tiempos: () => import('./ui/circuits/Challenge').then((m) => m.Challenge),
  directo: () => import('./ui/live/Live').then((m) => m.Live),
  mods: () => import('./ui/settings/Mods').then((m) => m.Mods),
  telemetria: () => import('./ui/session/Telemetry').then((m) => m.Telemetry),
  combustible: () => import('./ui/settings/FuelCalc').then((m) => m.FuelCalc),
  sesion: () => import('./ui/session/Peripherals').then((m) => m.Peripherals),
  actividades: () => import('./ui/activities/Activities').then((m) => m.Activities),
  estadisticas: () => import('./ui/activities/Stats').then((m) => m.Stats),
  crono: () => import('./ui/crono/Crono').then((m) => m.Crono),
  camiones: () => import('./ui/truck/Trucks').then((m) => m.Trucks),
  ajustes: () => import('./ui/settings/Settings').then((m) => m.Settings),
}
const ready = new Map<Route, ComponentType>([['inicio', Home]])
const load = async (route: Route): Promise<void> => {
  if (!ready.has(route)) ready.set(route, await LOAD[route as keyof typeof LOAD]())
}
/** Con la app ya en pantalla se van trayendo las demás, de una en una: al cambiar de sección no hay espera. */
async function loadRest(): Promise<void> {
  for (const route of Object.keys(LOAD) as Route[]) await load(route).catch(() => undefined)
}

function Screen({ route }: { route: Route }) {
  const [, loaded] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let here = true
    if (!ready.has(route)) load(route).then(() => here && loaded(true), () => here && setFailed(true))
    return () => { here = false }
  }, [])
  const View = ready.get(route)
  if (View) return <View />
  // pasa si la app se actualizó con la ventana abierta: el archivo antiguo ya no está
  return failed ? <div class="panel" role="alert"><p>No se pudo abrir esta pantalla.</p><button type="button" class="primary" onClick={() => location.reload()}>Volver a cargar</button></div> : null
}

export function App() {
  const [route, setRoute] = useState(currentRoute())
  useMode() // al cambiar de modo se repinta la pantalla, sin volver a montarla (no repite la entrada)
  useEffect(() => {
    startTelemetry()
    const stopLan = startLanHost()
    void reclassifyCircuits() // los circuitos que no se cierran son tramos
    const later = setTimeout(loadRest, 1500)
    let shown = currentRoute()
    const onHash = () => {
      const to = currentRoute()
      if (to === shown) return
      shown = to
      void morph(() => setRoute(to), () => !!document.querySelector('main')?.firstElementChild)
    }
    addEventListener('hashchange', onHash)
    return () => {
      stopLan?.()
      clearTimeout(later)
      removeEventListener('hashchange', onHash)
    }
  }, [])

  return (
    <>
      <Backdrop />
      <main key={route}>
        <Screen route={route} />
      </main>
      <SideMenu route={route} />
      <Welcome onDone={startTour} />
      <Tour />
    </>
  )
}
