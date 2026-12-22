const I = { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', width: 26, height: 26, viewBox: '0 0 24 24' } as const

/** Un icono por pantalla: los usan los mosaicos del inicio y el carril lateral. */
export const ICONS = {
  inicio: <svg {...I}><rect x="3" y="3" width="8" height="8" rx="2" /><rect x="13" y="3" width="8" height="5" rx="2" /><rect x="13" y="11" width="8" height="10" rx="2" /><rect x="3" y="14" width="8" height="7" rx="2" /></svg>,
  garaje: <svg {...I}><path d="M3 11l9-7 9 7v9H3z" /><path d="M7 20v-6h10v6" /></svg>,
  sesion: <svg {...I}><path d="M4 18a8 8 0 1 1 16 0" /><path d="M12 18l4-6" /><circle cx="12" cy="18" r="1.2" /></svg>,
  directo: <svg {...I}><circle cx="12" cy="12" r="2" /><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14" /></svg>,
  camiones: <svg {...I}><path d="M2 6h12v10H2zM14 9h4l3 3v4h-7" /><circle cx="6" cy="18" r="2" /><circle cx="17" cy="18" r="2" /></svg>,
  tramos: <svg {...I}><path d="M6 21c0-5 12-6 12-11S9 7 9 4" /><circle cx="6" cy="21" r="1.6" /><path d="M9 4h6l-2 2 2 2H9" /></svg>,
  crono: <svg {...I}><circle cx="12" cy="13.5" r="7.5" /><path d="M12 13.5 15 10.500M9.500 2.500h5M12 2.500V6M18.500 7l1.500-1.500" /></svg>,
  analisis: <svg {...I}><path d="M3 17l5-6 4 3 5-8 4 5" /><path d="M3 21h18" /></svg>,
  actividades: <svg {...I}><circle cx="12" cy="13" r="8" /><path d="M12 9v4l3 2" /><path d="M9 3h6" /></svg>,
  herramientas: <svg {...I}><path d="M3 8h18v12H3zM8 8V4h8v4M3 13h18M10 11v4h4v-4" /></svg>,
  circuitos: <svg {...I}><path d="M5 21V4" /><path d="M5 4h12l-2 4 2 4H5" /></svg>,
  tiempos: <svg {...I}><path d="M8 4h8v4a4 4 0 0 1-8 0z" /><path d="M8 6H4v1a3 3 0 0 0 3 3M16 6h4v1a3 3 0 0 1-3 3M12 12v4M8 20h8M10 16h4" /></svg>,
  combustible: <svg {...I}><path d="M5 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M4 21h12M15 9h2a2 2 0 0 1 2 2v5a1.500 1.500 0 0 0 3 0V8l-3-3" /><path d="M8 7h4" /></svg>,
  mods: <svg {...I}><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.2-.4-.4-2.2z" /></svg>,
  estadisticas: <svg {...I}><path d="M5 20v-7M12 20V5M19 20v-11" /></svg>,
  ajustes: <svg {...I}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>,
} as const

const TILES = [
  ['#/garaje', 'Garaje', ICONS.garaje],
  ['#/actividades', 'Actividades', ICONS.actividades],
  ['#/directo', 'Sesión', ICONS.directo],
  ['#/sesion', 'Periféricos', ICONS.sesion],
  ['#/camiones', 'Camiones', ICONS.camiones],
  ['#/herramientas/telemetria', 'Telemetría', ICONS.analisis],
  ['#/circuitos', 'Localizaciones', ICONS.circuitos],
  ['#/herramientas/mods', 'Mods', ICONS.mods],
  ['#/estadisticas', 'Estadísticas', ICONS.estadisticas],
] as const

/** Fila de mosaicos de cristal para saltar a cada sección, como en el inicio de Gran Turismo. */
export function SectionTiles() {
  return (
    <nav class="tiles" aria-label="Secciones">
      {TILES.map(([href, label, icon]) => (
        <a class="tile-link" href={href} key={href}>
          <span class="tile-ico">{icon}</span>
          <span class="tile-label">{label}</span>
        </a>
      ))}
    </nav>
  )
}
