import { Live } from './ui/live/Live'
import { useEffect, useState } from 'preact/hooks'
import { Activities } from './ui/activities/Activities'
import { Backdrop } from './ui/shared/Backdrop'
import { Challenge } from './ui/circuits/Challenge'
import { Circuits } from './ui/circuits/Circuits'
import { Crono } from './ui/session/Crono'
import { Garage } from './ui/garage/Garage'
import { Home } from './ui/home/Home'
import { currentRoute, SideMenu } from './ui/shared/nav'
import { Trucks } from './ui/truck/Trucks'
import { Tools } from './ui/settings/Tools'
import { Session } from './ui/session/Session'
import { Settings } from './ui/settings/Settings'
import { reclassifyCircuits } from './db/repo'
import { startLanHost } from './sync/lan'
import { startTelemetry } from './telemetry/bridge'
import { Stats } from './ui/activities/Stats'
import { Welcome } from './ui/home/Welcome'
import { useMode } from './ui/shared/mode'
import './apple.css'
import './motion.css'

export function App() {
  const [route, setRoute] = useState(currentRoute())
  useMode() // al cambiar de modo se repinta la pantalla, sin volver a montarla (no repite la entrada)
  useEffect(startTelemetry, [])
  useEffect(startLanHost, [])
  useEffect(() => { void reclassifyCircuits() }, []) // los circuitos que no se cierran son tramos
  useEffect(() => {
    const onHash = () => setRoute(currentRoute())
    addEventListener('hashchange', onHash)
    return () => removeEventListener('hashchange', onHash)
  }, [])

  return (
    <>
      <Backdrop />
      <main key={route} class="cam">
        {route === 'inicio' && <Home />}
        {route === 'garaje' && <Garage />}
        {route === 'actividades' && <Activities />}
        {route === 'sesion' && <Session />}
        {route === 'directo' && <Live />}
        {route === 'crono' && <Crono />}
        {route === 'herramientas' && <Tools />}
        {route === 'circuitos' && <Circuits />}
        {route === 'tiempos' && <Challenge />}
        {route === 'camiones' && <Trucks />}
        {route === 'estadisticas' && <Stats />}
        {route === 'ajustes' && <Settings />}
      </main>
      <SideMenu route={route} />
      <Welcome />
    </>
  )
}
