import { useState } from 'preact/hooks'
import { NamePanel } from '../home/ProfileCard'
import { TelemetryPanel } from '../session/TelemetryPanel'
import { Backup } from './Backup'
import { ColorPicker } from './ColorPicker'
import { GroqKey, MapboxKey } from './Keys'
import { Reset } from './Reset'
import { SyncPanel } from './SyncPanel'
import { startTour } from '../tour/Tour'
import { setTilt, tiltAvailable, tiltOn } from '../../lib/tilt'

const TourPanel = () => (
    <section class="panel" aria-label="Tutorial">
      <h2>Tutorial</h2>
      <p class="muted">La vuelta de reconocimiento que sale al entrar por primera vez: doce notas que recorren la app y te dicen qué se rellena solo con la telemetría.</p>
      <button type="button" onClick={startTour}>Ver el tutorial</button>
    </section>
)

/** Solo en móviles y tabletas. */
function TiltPanel() {
  const [on, setOn] = useState(tiltOn)
  const [denied, setDenied] = useState(false)
  if (!tiltAvailable()) return null
  return (
    <section class="panel" aria-label="Giroscopio">
      <h2>Giroscopio</h2>
      <label class="check"><input type="checkbox" checked={on} onChange={async (e) => {
        const box = e.currentTarget, want = box.checked
        const now = await setTilt(want)
        box.checked = now
        setOn(now)
        setDenied(want && !now)
      }} />Mover la app al inclinar el móvil</label>
      <p class="muted">Tu pase se ladea, las llaves del garaje cuelgan hacia donde inclinas y en la repetición 3D miras alrededor.</p>
      {denied && <p class="notice" role="alert">El iPhone no ha dado permiso. Cierra RaceLife del todo, ábrela otra vez y acéptalo cuando te lo pregunte.</p>}
    </section>
  )
}

const MapData = () => (
    <section class="panel" aria-label="Datos de mapas">
      <h2>Datos de mapas</h2>
      <p class="muted">
        Los trazados de los circuitos proceden de OpenStreetMap, © colaboradores de OpenStreetMap, bajo licencia ODbL.{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">Más información</a>
      </p>
      <p class="muted">Al buscar un mapa solo se envía a OpenStreetMap el texto que escribes en la búsqueda. Si activas la ayuda de IA, a Groq se le envía además el nombre del circuito, el simulador y el tipo (y la posición del lugar si pides un trazado aproximado).</p>
    </section>
)

const Legal = () => (
    <section class="panel" aria-label="Aviso legal">
      <h2>Aviso legal</h2>
      <p class="muted">RaceLife es el proyecto de un fan, de código abierto y sin ánimo de lucro: no se vende ni se gana dinero con él. Las imágenes de coches y circuitos, los logotipos y los nombres de marcas y juegos no son mías: pertenecen a sus dueños (fabricantes, estudios y autores de las fotos) y se usan solo para identificar cada coche y circuito. No tiene relación con ninguno de ellos ni su aprobación.</p>
    </section>
)

/** Cada apartado y sus paneles, en orden. */
const TABS = {
  yo: ['Tú', [NamePanel, ColorPicker, TiltPanel, TourPanel]],
  juego: ['Juego y telemetría', [TelemetryPanel]],
  datos: ['Copias y sincronización', [SyncPanel, Backup]],
  avanzado: ['Avanzado', [GroqKey, MapboxKey, MapData, Legal, Reset]],
} as const
type Tab = keyof typeof TABS

export function Settings() {
  const [tab, setTab] = useState<Tab>(() => {
    const asked = location.hash.split('/')[2]
    return asked in TABS ? (asked as Tab) : 'yo'
  })
  return (
    <section class="settings">
      <h1>Ajustes</h1>
      <nav class="lb-tabs settings-tabs" role="tablist" aria-label="Apartados de ajustes">
        {(Object.keys(TABS) as Tab[]).map((id) => (
          <button key={id} role="tab" aria-selected={id === tab} class={id === tab ? 'on' : ''} onClick={() => setTab(id)}>{TABS[id][0]}</button>
        ))}
      </nav>
      <div class={`settings-cols ${tab}`} key={tab}>{TABS[tab][1].map((Panel, i) => <Panel key={i} />)}</div>
      <p class="muted">Todo se guarda solo en este dispositivo.</p>
    </section>
  )
}
