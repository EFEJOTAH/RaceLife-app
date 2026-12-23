import { render } from 'preact'
import '@fontsource/saira-stencil-one/latin-400.css'
import '@fontsource/permanent-marker/latin-400.css'
// El sistema primero, luego las piezas compartidas y después cada pantalla: van juntas aquí aunque su código se cargue más tarde.
import './ui.css'
import './ui/shared/parts.css'
import './ui/shared/nav.css'
import './ui/shared/syncGuide.css'
import './ui/home/home.css'
import './ui/home/pass.css'
import './ui/home/welcome.css'
import './ui/garage/garage.css'
import './ui/circuits/circuits.css'
import './ui/circuits/times.css'
import './ui/live/live.css'
import './ui/session/telemetry.css'
import './ui/session/periph.css'
import './ui/activities/activities.css'
import './ui/activities/races.css'
import './ui/activities/stats.css'
import './ui/crono/crono.css'
import './ui/truck/truck.css'
import './ui/settings/settings.css'
import './motion.css'
import { App } from './app.tsx'
import { applyColors, getColors } from './lib/colors'

// Pide almacenamiento persistente para que el navegador no borre los datos. Si no hay soporte, no pasa nada.
navigator.storage?.persist?.()?.catch(() => {})

applyColors(getColors())
render(<App />, document.getElementById('app')!)
