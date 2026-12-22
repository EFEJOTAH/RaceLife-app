import { Fragment } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { sectionInMode } from '../../domain/mode'
import { TYPE_LABEL, type CircuitKind, type VehicleType } from '../../domain/types'
import { setMode, useMode } from './mode'
import { ICONS } from '../home/SectionTiles'

// el orden es el que pidió el usuario; Herramientas (Mods, Telemetría, Tramos) ocupa el sitio del antiguo Análisis. Lo usan los tres menús.
export const ROUTES = [
  ['inicio', 'Inicio'],
  ['garaje', 'Garaje'],
  ['circuitos', 'Localizaciones'],
  ['tiempos', 'Tabla de tiempos'],
  ['directo', 'Sesión'],
  ['herramientas', 'Herramientas'],
  ['sesion', 'Periféricos'],
  ['actividades', 'Actividades'],
  ['estadisticas', 'Estadísticas'],
  ['crono', 'Crono GPS'],
  ['camiones', 'Camiones'],
  ['ajustes', 'Ajustes'],
] as const

export type Route = (typeof ROUTES)[number][0]

export function currentRoute(): Route {
  // lo que va detrás de la primera barra lo entiende cada sección (#/circuitos/tramos)
  const hash = location.hash.replace(/^#\//, '').split('/')[0]
  return ROUTES.find(([key]) => key === hash)?.[0] ?? 'inicio'
}

/** Lo que se puede elegir dentro de Localizaciones: el final de la dirección, el nombre y el tipo que enseña. */
export const PLACES: readonly { slug: string; label: string; kind?: CircuitKind }[] = [
  { slug: '', label: 'Todas' },
  { slug: 'tramos', label: 'Tramos', kind: 'stage' },
  { slug: 'circuitos', label: 'Circuitos', kind: 'circuit' },
  { slug: 'mundo', label: 'Mundo abierto', kind: 'road' },
]
export const placeHref = (slug: string) => `#/circuitos${slug && `/${slug}`}`

/** Lo que va detrás de la sección en la dirección (#/circuitos/tramos → tramos). */
export function useSlug() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const on = () => setHash(location.hash)
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  return hash.split('/')[2]
}

/** Lo que cuelga de Herramientas en el menú. En Real solo queda Telemetría. */
export const TOOLS = [
  { slug: 'mods', label: 'Mods', icon: ICONS.mods },
  { slug: 'telemetria', label: 'Telemetría', icon: ICONS.analisis },
  { slug: 'combustible', label: 'Calculadora', icon: ICONS.combustible },
] as const // Tramos desactivado por ahora (pedido del usuario): para volver a activarlo, añadir { slug: 'tramos', label: 'Tramos', icon: ICONS.tramos }

/** Las herramientas del modo y la que está puesta: la de la dirección o, si no la hay, la primera. */
export function useTools(mode: VehicleType) {
  const slug = useSlug()
  const shown = TOOLS.filter((t) => sectionInMode(t.slug, mode))
  return { shown, current: (shown.find((t) => t.slug === slug) ?? shown[0]).slug }
}

export function usePlace() {
  const slug = useSlug()
  return PLACES.find((p) => p.slug === slug) ?? PLACES[0]
}

/** En el menú lateral, una raya separa los grupos: tú y tus coches · pista · números y extras. */
const GROUP_START: Route[] = ['circuitos', 'estadisticas']

/** Las secciones de la barra inferior del móvil; el resto salen en «Más». */
const TABS: Record<VehicleType, Route[]> = { real: ['inicio', 'garaje', 'actividades', 'crono'], virtual: ['inicio', 'garaje', 'actividades', 'sesion'] }

/** El interruptor Real / Virtual, debajo del nombre de la app. Si la pantalla en la que estás no es del otro modo, vuelve a Inicio. */
export function ModeSwitch({ mode }: { mode: VehicleType }) {
  return (
    <div class="type-switch mode-switch" role="group" aria-label="Real o virtual">
      {(['virtual', 'real'] as const).map((t) => (
        <button
          key={t}
          type="button"
          aria-pressed={t === mode}
          onClick={() => {
            if (sectionInMode(currentRoute(), t)) return setMode(t)
            // primero se sale de la sección, para no pintarla un instante en el otro modo
            addEventListener('hashchange', () => setMode(t), { once: true })
            location.hash = '#/inicio'
          }}
        >
          {TYPE_LABEL[t]}
        </button>
      ))}
    </div>
  )
}

/** ¿Está abierto el menú lateral fijo de las pantallas anchas? Abierto por defecto; la elección se recuerda en este dispositivo. */
const readRail = () => {
  try {
    return localStorage.getItem('petrolapp-rail') !== 'closed'
  } catch {
    return true
  }
}

/** Navegación: barra lateral en pantallas anchas; en el móvil, barra inferior y una hoja con todas las secciones. */
export function SideMenu({ route }: { route: Route }) {
  const [open, setOpen] = useState(false)
  const mode = useMode()
  const routes = ROUTES.filter(([key]) => sectionInMode(key, mode))
  const tabs = routes.map(([key]) => key).filter((key) => TABS[mode].includes(key))
  const tools = useTools(mode)
  const [toolsOpen, setToolsOpen] = useState(true)
  const toolLink = (t: (typeof TOOLS)[number]) => {
    const on = route === 'herramientas' && t.slug === tools.current
    return (
      <a key={t.slug} href={`#/herramientas/${t.slug}`} class={`sub${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined} title={t.label} onClick={() => setOpen(false)}>
        {t.icon}
        <span>{t.label}</span>
      </a>
    )
  }
  const [railOpen, setRailOpen] = useState(readRail)
  useEffect(() => {
    document.body.dataset.rail = railOpen ? 'open' : 'closed'
  }, [railOpen])
  const toggleRail = () =>
    setRailOpen((o) => {
      try {
        localStorage.setItem('petrolapp-rail', o ? 'closed' : 'open')
      } catch {
        /* sin almacenamiento: vale solo para esta sesión */
      }
      return !o
    })
  const button = useRef<HTMLButtonElement>(null)
  const sheet = useRef<HTMLElement>(null)
  const drag = useRef<{ y: number; at: number; v: number } | undefined>(undefined)
  // La hoja sigue al dedo; al soltar, la velocidad decide hacia dónde iba (proyección del gesto). Hacia arriba ofrece resistencia.
  const dragSheet = {
    onPointerDown: (e: PointerEvent) => {
      ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
      drag.current = { y: e.clientY, at: e.timeStamp, v: 0 }
      sheet.current!.style.transition = 'none'
    },
    onPointerMove: (e: PointerEvent) => {
      const d = drag.current
      if (!d) return
      const dy = e.clientY - d.y
      d.v = e.movementY / Math.max(1, e.timeStamp - d.at) // px/ms
      d.at = e.timeStamp
      sheet.current!.style.transform = `translateY(${dy > 0 ? dy : -Math.sqrt(-dy) * 2}px)`
    },
    onPointerUp: (e: PointerEvent) => {
      const d = drag.current
      if (!d) return
      drag.current = undefined
      const el = sheet.current!
      const close = e.clientY - d.y + d.v * 200 > el.offsetHeight / 2
      el.style.transition = el.style.transform = ''
      if (close) setOpen(false)
    },
  }
  const first = useRef<HTMLAnchorElement>(null)
  const wasOpen = useRef(false)

  // Al cambiar de pantalla se cierra; al abrir, el foco va al primer enlace; al cerrar, vuelve al botón.
  useEffect(() => setOpen(false), [route])
  useEffect(() => {
    // con el menú abierto, la pantalla de detrás no recibe foco ni toques (la barra inferior sí); al cerrar, el foco vuelve al botón
    document.querySelector('main')?.toggleAttribute('inert', open)
    if (!open) {
      if (wasOpen.current) button.current?.focus()
      wasOpen.current = false
      return
    }
    wasOpen.current = true
    first.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        button.current?.focus()
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [open])

  return (
    <>
      <header class="topbar">
        <span class="brand">RaceLife</span>
      </header>
      <nav class={`rail${railOpen ? ' open' : ''}`} aria-label="Secciones">
        <button type="button" class="rail-toggle" aria-expanded={railOpen} aria-label={railOpen ? 'Cerrar el menú lateral' : 'Abrir el menú lateral'} onClick={toggleRail}>
          <span class="rail-chev" aria-hidden="true">{railOpen ? '‹' : '☰'}</span>
          <span class="rail-brand">RaceLife</span>
        </button>
        <ModeSwitch mode={mode} />
        {routes.map(([key, label]) =>
          key === 'herramientas' ? (
            <Fragment key={key}>
              <button type="button" class={`nav-group${key === route ? ' here' : ''}`} aria-expanded={toolsOpen} title={label} onClick={() => setToolsOpen(!toolsOpen)}>
                {ICONS[key]}
                <span>{label}</span>
              </button>
              {toolsOpen && tools.shown.map(toolLink)}
            </Fragment>
          ) : (
            <a key={key} href={`#/${key}`} class={`${key === route ? 'on' : ''}${GROUP_START.includes(key) ? ' sep' : ''}`} aria-label={label} title={label} aria-current={key === route ? 'page' : undefined}>
              {ICONS[key]}
              <span>{label}</span>
            </a>
          ),
        )}
      </nav>
      <nav class="tabbar" aria-label="Accesos">
        {tabs.map((key) => (
          <a href={`#/${key}`} class={key === route ? 'on' : ''} aria-current={key === route ? 'page' : undefined} onClick={() => setOpen(false)}>
            {ICONS[key]}
            <span>{ROUTES.find(([k]) => k === key)![1]}</span>
          </a>
        ))}
        <button ref={button} type="button" class={tabs.includes(route) ? '' : 'on'} aria-expanded={open} aria-controls="menu" onClick={() => setOpen(!open)}>
          <span aria-hidden="true">{open ? '✕' : '☰'}</span>
          <span>{open ? 'Cerrar' : 'Más'}</span>
        </button>
      </nav>
      <div class={`scrim${open ? ' on' : ''}`} onClick={() => setOpen(false)} aria-hidden="true" />
      <nav id="menu" ref={sheet} class={`drawer${open ? ' on' : ''}`} aria-label="Más secciones" inert={!open}>
        {/* el asa: tirando de ella hacia abajo se cierra */}
        <div class="drawer-head" {...dragSheet} onPointerCancel={dragSheet.onPointerUp} />
        <span class="brand">RaceLife</span>
        <ModeSwitch mode={mode} />
        {routes.filter(([key]) => !tabs.includes(key)).map(([key, label], i) =>
          key === 'herramientas' ? (
            <div key={key} class="nav-sub" role="group" aria-label={label}>
              <p class="nav-head">{label}</p>
              {tools.shown.map(toolLink)}
            </div>
          ) : (
            <a
              key={key}
              ref={i === 0 ? first : undefined}
              href={`#/${key}`}
              class={key === route ? 'on' : ''}
              aria-current={key === route ? 'page' : undefined}
              onClick={() => setOpen(false)}
            >
              {ICONS[key]}
              {label}
            </a>
          ),
        )}
      </nav>
    </>
  )
}
