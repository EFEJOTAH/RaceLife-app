import { useEffect, useRef, useState } from 'preact/hooks'
import { sectionInMode } from '../../domain/mode'
import { TYPE_LABEL, type CircuitKind, type VehicleType } from '../../domain/types'
import { setMode, useMode } from './mode'
import { ICONS } from './icons'
import { morph } from '../../lib/morph'
import { readText, writeText } from '../../lib/store'

// Clave, nombre y grupo, de lo que más se abre a lo que menos: conducir, repasar y, al final, lo que se prepara una vez. Lo usan los tres menús.
// Tramos está desactivado (pedido del usuario): para volver a activarlo, añadir aquí ['tramos', 'Tramos', 'Tu paddock'] y su pantalla en LOAD (app.tsx).
export const ROUTES = [
  ['inicio', 'Inicio', ''],
  ['crono', 'Crono GPS', 'Al volante'],
  ['directo', 'Sesión', 'Al volante'],
  ['telemetria', 'Telemetría', 'Al volante'],
  ['tiempos', 'Tabla de tiempos', 'Al volante'],
  ['combustible', 'Calculadora', 'Al volante'],
  ['camiones', 'Camiones', 'Al volante'],
  ['actividades', 'Actividades', 'Tu historial'],
  ['estadisticas', 'Estadísticas', 'Tu historial'],
  ['garaje', 'Garaje', 'Tu paddock'],
  ['circuitos', 'Localizaciones', 'Tu paddock'],
  ['mods', 'Mods', 'Tu paddock'],
  ['sesion', 'Periféricos', 'Tu paddock'],
  ['ajustes', 'Ajustes', ''],
] as const

export type Route = (typeof ROUTES)[number][0]

export function currentRoute(): Route {
  // lo que va detrás de la primera barra lo entiende cada sección (#/circuitos/tramos); los enlaces de antes, #/herramientas/mods, siguen valiendo
  const [first, second] = location.hash.replace(/^#\//, '').split('/')
  const hash = first === 'herramientas' ? second || 'mods' : first
  return ROUTES.find(([key]) => key === hash)?.[0] ?? 'inicio'
}

/** Las secciones del modo, sin Inicio, repartidas en sus grupos. */
export function menuGroups(mode: VehicleType) {
  const groups: { label: string; items: { key: Route; label: string }[] }[] = []
  for (const [key, label, group] of ROUTES) {
    if (key === 'inicio' || !sectionInMode(key, mode)) continue
    if (groups.at(-1)?.label !== group) groups.push({ label: group, items: [] })
    groups.at(-1)!.items.push({ key, label })
  }
  return groups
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

export function usePlace() {
  const slug = useSlug()
  return PLACES.find((p) => p.slug === slug) ?? PLACES[0]
}

/** La barra inferior del móvil: en el centro, bajo el pulgar, lo que se abre para conducir. */
const TABS: Record<VehicleType, Route[]> = { real: ['inicio', 'garaje', 'crono', 'actividades'], virtual: ['inicio', 'telemetria', 'directo', 'actividades'] }

/** El menú del móvil: lo de la barra y lo que queda para la hoja, sin repetir. */
export function phoneMenu(mode: VehicleType) {
  const all = ROUTES.filter(([key]) => sectionInMode(key, mode)).map(([key, label]) => ({ key, label }))
  return { tabs: TABS[mode].map((key) => all.find((i) => i.key === key)!), rest: all.filter((i) => !TABS[mode].includes(i.key)) }
}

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
const readRail = () => readText('petrolapp-rail') !== 'closed'

/** Navegación: barra lateral en pantallas anchas; en el móvil, barra inferior y una hoja con las demás secciones. */
export function SideMenu({ route }: { route: Route }) {
  const [open, setOpen] = useState(false)
  const mode = useMode()
  const groups = menuGroups(mode)
  const { tabs, rest } = phoneMenu(mode)
  let row = 0 // entran pintándose una detrás de otra, como en Inicio
  const link = (key: Route, label: string) => (
    <a key={key} href={`#/${key}`} class={key === route ? 'on' : ''} title={label} style={{ '--row': row++ } as Record<string, number>} aria-current={key === route ? 'page' : undefined} onClick={() => setOpen(false)}>
      {ICONS[key]}
      <span>{label}</span>
    </a>
  )
  const [railOpen, setRailOpen] = useState(readRail)
  useEffect(() => {
    document.body.dataset.rail = railOpen ? 'open' : 'closed'
  }, [railOpen])
  const toggleRail = () => {
    const now = railOpen ? 'closed' : 'open'
    writeText('petrolapp-rail', now)
    void morph(() => setRailOpen(!railOpen), () => document.body.dataset.rail === now, 'rail')
  }
  const button = useRef<HTMLButtonElement>(null)
  const sheet = useRef<HTMLElement>(null)
  const drag = useRef<{ y: number; last: number; at: number; v: number } | undefined>(undefined)
  // La hoja sigue al dedo; al soltar, la velocidad decide hacia dónde iba (proyección del gesto). Hacia arriba ofrece resistencia.
  const dragSheet = {
    onPointerDown: (e: PointerEvent) => {
      ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
      drag.current = { y: e.clientY, last: e.clientY, at: e.timeStamp, v: 0 }
      sheet.current!.style.transition = 'none'
    },
    onPointerMove: (e: PointerEvent) => {
      const d = drag.current
      if (!d) return
      const dy = e.clientY - d.y
      d.v = (e.clientY - d.last) / Math.max(1, e.timeStamp - d.at) // px/ms
      d.last = e.clientY
      d.at = e.timeStamp
      sheet.current!.style.transform = `translateY(${dy > 0 ? dy : -Math.sqrt(-dy) * 2}px)`
    },
    onPointerUp: (e: PointerEvent) => {
      const d = drag.current
      if (!d) return
      drag.current = undefined
      const el = sheet.current!
      // un tirón rápido la cierra aunque sea corto; si se para el dedo antes de soltar, cuenta solo dónde está
      const v = e.timeStamp - d.at > 80 ? 0 : d.v
      const close = v > 0.4 || e.clientY - d.y + v * 200 > el.offsetHeight / 2
      el.style.transition = el.style.transform = ''
      if (close) setOpen(false)
    },
  }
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
    sheet.current?.querySelector('a')?.focus()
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
      <nav class={`rail${railOpen ? ' open' : ''}`} aria-label="Secciones">
        <button type="button" class="rail-toggle" aria-expanded={railOpen} aria-label={railOpen ? 'Cerrar el menú lateral' : 'Abrir el menú lateral'} onClick={toggleRail}>
          <span class="rail-chev" aria-hidden="true">{railOpen ? '‹' : '☰'}</span>
          <span class="rail-brand">RaceLife</span>
        </button>
        <ModeSwitch mode={mode} />
        {link('inicio', 'Inicio')}
        {groups.map((g) => (
          <div key={g.label} class="nav-set" role="group" aria-label={g.label || undefined}>
            {g.label && <p>{g.label}</p>}
            {g.items.map((i) => link(i.key, i.label))}
          </div>
        ))}
      </nav>
      <nav class="tabbar" aria-label="Accesos">
        {tabs.map(({ key, label }) => (
          <a key={key} href={`#/${key}`} class={key === route && !open ? 'on' : ''} aria-current={key === route ? 'page' : undefined} onClick={() => setOpen(false)}>
            <i>{ICONS[key]}</i>
            <span>{label}</span>
          </a>
        ))}
        <button ref={button} type="button" class={open || !tabs.some((t) => t.key === route) ? 'on' : ''} aria-expanded={open} aria-controls="menu" onClick={() => setOpen(!open)}>
          <i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">{open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h10" />}</svg></i>
          <span>{open ? 'Cerrar' : 'Menú'}</span>
        </button>
      </nav>
      <div class={`scrim${open ? ' on' : ''}`} onClick={() => setOpen(false)} aria-hidden="true" />
      <nav id="menu" ref={sheet} class={`drawer${open ? ' on' : ''}`} aria-label="Más secciones" inert={!open}>
        {/* el asa: tirando de ella hacia abajo se cierra */}
        <div class="drawer-head" {...dragSheet} onPointerCancel={dragSheet.onPointerUp} />
        <div class="drawer-top">
          <span class="brand">RaceLife</span>
          <ModeSwitch mode={mode} />
        </div>
        <div class="drawer-grid">{rest.map((i) => link(i.key, i.label))}</div>
      </nav>
    </>
  )
}
