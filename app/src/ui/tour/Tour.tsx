import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { setMode } from '../shared/mode'
import { Crest, Curve, Finish } from '../home/Welcome'
import { placeCard, type Box } from './place'
import './tour.css'

const START = 'racelife-tour'
/** Empieza la vuelta de reconocimiento: la primera vez que entras, y desde Ajustes cuando quieras. */
export const startTour = () => dispatchEvent(new Event(START))

interface Stop { go: string; /** lo que se señala: el primero que esté a la vista */ on: string[]; sign: ComponentChildren; title: string; text: string; /** lo que rellena la telemetría sin tocar nada */ auto?: string }

const L = <Curve dir="l" />
const R = <Curve dir="r" />
const STOPS: Stop[] = [
  { go: 'inicio', on: ['.gh-menu', '.rail.open', '.tabbar'], sign: L, title: 'El paddock', text: 'Desde este menú vas a todo: primero lo que preparas, después lo que usas al volante y al final tu historial.', auto: 'lo que veas marcado así lo rellena la telemetría. Tú solo conduces.' },
  { go: 'ajustes/juego', on: ['.sync-games', 'main .panel', 'main h1'], sign: <Crest />, title: 'Conecta tu simulador', text: 'Pulsa Sincronizar en tu juego y sigue lo que te diga. Se hace una sola vez.', auto: 'al abrir el juego se conecta y apunta el coche, el circuito y cada tiempo.' },
  { go: 'garaje', on: ['.gx .empty-state', '.gx .actions .primary', 'main h1'], sign: R, title: 'Tu garaje', text: 'Cada coche cuelga aquí con su llave. Si quieres añadir uno a mano, es este botón.', auto: 'el coche que conduces en el simulador, con sus kilómetros y su foto si el juego la trae.' },
  { go: 'circuitos', on: ['.locs .empty-state', '.locs .primary', 'main h1'], sign: L, title: 'Circuitos y tramos', text: 'Los sitios donde has corrido, con su ficha. También puedes añadirlos tú.', auto: 'el circuito, su trazado y su longitud, dibujados con tu propia vuelta.' },
  { go: 'sesion', on: ['.px > :nth-child(2)', 'main h1'], sign: R, title: 'Volante y pedales', text: 'Muévelos y los verás moverse aquí. Si un pedal va al revés, se corrige en esta pantalla.', auto: 'los mandos que tengas conectados aparecen sin buscarlos.' },
  { go: 'directo', on: ['.waiting', '.tower', 'main h1'], sign: <Curve dir="r" tight />, title: 'La carrera en directo', text: 'Déjala en otra pantalla mientras corres: posiciones, banderas, ruedas y las vueltas de gasolina que te quedan.', auto: 'toda la pantalla, en cuanto sales a pista.' },
  { go: 'tiempos', on: ['.challenge .lb', 'main .empty-state', 'main h1'], sign: L, title: 'Tabla de tiempos', text: 'Tus mejores vueltas, ordenadas por circuito y por coche.', auto: 'cada tiempo se apunta al cruzar la meta, con sus sectores. Las salidas de boxes no cuentan.' },
  { go: 'telemetria', on: ['.tele .empty-state', '.tele .ana-pick', 'main h1'], sign: <Curve dir="l" open />, title: 'Dónde pierdes tiempo', text: 'Elige una vuelta y compárala con la mejor. Arrastra sobre la gráfica y el coche avanza por el circuito.', auto: 'cada vuelta queda grabada, y las de tus rivales más rápidos si el juego las da.' },
  { go: 'camiones', on: ['main .bar', 'main header', 'main h1'], sign: R, title: 'Camiones', text: 'El mapa y el cuadro de tu camión de Euro Truck Simulator 2 mientras conduces.', auto: 'la ruta, la carga y cada entrega que terminas, en la bitácora.' },
  { go: 'estadisticas', on: ['main .bar', 'main h1'], sign: L, title: 'Tu historial', text: 'En Actividad, tus kilómetros y horas. En Carreras, la clasificación completa de cada una.', auto: 'cada sesión y cada carrera. Si subes al podio, la copa va a la vitrina.' },
  { go: 'inicio', on: ['.gh-head .mode-switch', '.rail.open .mode-switch', '.tabbar button'], sign: <Crest />, title: 'También en la calle', text: 'Cambia de Virtual a Real para tus coches de verdad. Lleva el móvil en el coche y pulsa Empezar en el Crono GPS.', auto: 'tus vueltas, los sectores y el trazado, con el GPS.' },
  { go: 'ajustes/datos', on: ['.settings-cols', 'main h1'], sign: <Finish />, title: 'Guarda una copia', text: 'Esto sí te toca a ti: todo se queda en este ordenador, así que haz una copia de vez en cuando. Para repetir el tutorial, entra en Ajustes.' },
]

/** El primero de la lista que se ve: el menú puede estar plegado, y en el móvil es otro. */
const find = (selectors: string[]) => {
  for (const s of selectors) {
    const el = document.querySelector<HTMLElement>(s)
    if (el && el.offsetWidth > 0 && el.offsetHeight > 0) return el
  }
}
const same = (a?: Box, b?: Box) => a?.left === b?.left && a?.top === b?.top && a?.width === b?.width && a?.height === b?.height

/**
 * Vuelta de reconocimiento, como antes de un rally: recorre las pantallas de verdad y en cada una
 * una hoja de la libreta del copiloto dice para qué sirve lo que señala.
 */
export function Tour() {
  const [at, setAt] = useState<number>()
  const [target, setTarget] = useState<Box>()
  const [size, setSize] = useState({ width: 0, height: 0 })
  const card = useRef<HTMLDivElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  const stop = at === undefined ? undefined : STOPS[at]

  useEffect(() => {
    const on = () => { setMode('virtual'); setAt(0) }
    addEventListener(START, on)
    return () => removeEventListener(START, on)
  }, [])

  const end = () => { setAt(undefined); location.hash = '#/inicio' }
  const move = (by: number) => {
    const to = at! + by
    if (to < 0) return
    if (to >= STOPS.length) return end()
    setAt(to)
  }

  useEffect(() => {
    if (!stop) return
    location.hash = `#/${stop.go}`
    next.current?.focus()
    let shown: HTMLElement | undefined
    // la pantalla tarda un poco en llegar y se mueve al cambiar de tamaño: se vuelve a medir mientras dure la parada
    const measure = () => {
      const arrived = location.hash === `#/${stop.go}` && (stop.go === 'inicio' || !!document.querySelector('main h1'))
      const el = arrived ? find(stop.on) : undefined
      if (el && el !== shown) { shown = el; if (!el.closest('nav')) el.scrollIntoView({ block: 'nearest' }) }
      const r = el?.getBoundingClientRect()
      // lo que no cabe en la ventana se recorta: el marco nunca se sale
      const top = r && Math.max(0, r.top), left = r && Math.max(0, r.left)
      const box = r && { left: left!, top: top!, width: Math.min(innerWidth, r.right) - left!, height: Math.min(innerHeight, r.bottom) - top! }
      setTarget((old) => (same(old, box) ? old : box))
      const c = card.current
      if (c) setSize((old) => (old.width === c.offsetWidth && old.height === c.offsetHeight ? old : { width: c.offsetWidth, height: c.offsetHeight }))
    }
    measure()
    const timer = setInterval(measure, 120)
    addEventListener('resize', measure)
    return () => { clearInterval(timer); removeEventListener('resize', measure) }
  }, [at])

  // mientras dura, lo de detrás solo se mira
  useLayoutEffect(() => {
    if (!stop) return
    const keep = () => document.querySelectorAll('main, .rail, .tabbar').forEach((el) => el.toggleAttribute('inert', true))
    keep()
    const watch = new MutationObserver(keep) // al cambiar de pantalla llega un <main> nuevo
    watch.observe(document.querySelector('main')!.parentElement!, { childList: true })
    return () => { watch.disconnect(); document.querySelectorAll('main, .rail, .tabbar').forEach((el) => el.removeAttribute('inert')) }
  }, [!!stop])

  useEffect(() => {
    if (!stop) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') end()
      else if (e.key === 'ArrowRight') move(1)
      else if (e.key === 'ArrowLeft') move(-1)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [at])

  if (!stop || at === undefined) return null
  const where = placeCard(target, size, { width: innerWidth, height: innerHeight })
  const last = at === STOPS.length - 1
  return (
    <div class="tour" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-text tour-auto">
      <div class={`tour-spot${target ? '' : ' off'}`} style={target && { left: `${target.left - 6}px`, top: `${target.top - 6}px`, width: `${target.width + 12}px`, height: `${target.height + 12}px` }} aria-hidden="true" />
      <div class="tour-note" ref={card} style={{ transform: `translate(${where.left}px, ${where.top}px)`, visibility: size.width ? undefined : 'hidden' }}>
        <div class="tour-page" key={at} aria-live="polite">
          <p class="tour-km">{stop.sign}<span>Nota {at + 1} de {STOPS.length}</span></p>
          <h2 id="tour-title">{stop.title}</h2>
          <p id="tour-text">{stop.text}</p>
          {stop.auto && <p class="tour-auto" id="tour-auto"><mark>Se rellena solo:</mark> {stop.auto}</p>}
        </div>
        <div class="tour-go">
          {at > 0 && <button type="button" onClick={() => move(-1)}>Atrás</button>}
          {!last && <button type="button" class="tour-skip" onClick={end}>Saltar</button>}
          <button type="button" class="tour-next" ref={next} onClick={() => move(1)}>{last ? 'A correr' : 'Siguiente'}</button>
        </div>
      </div>
    </div>
  )
}
