import { render } from 'preact'
import './styles.css'
import './theme.css'
import './dirt.css'
import '@fontsource/saira-stencil-one/latin-400.css'
import '@fontsource/permanent-marker/latin-400.css'
import './grunge.css'
import { App } from './app.tsx'
import { applyColors, getColors } from './lib/colors'

// Pide almacenamiento persistente para que el navegador no borre los datos. Si no hay soporte, no pasa nada.
navigator.storage?.persist?.()?.catch(() => {})

applyColors(getColors())
render(<App />, document.getElementById('app')!)
