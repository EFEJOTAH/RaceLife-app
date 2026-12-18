// Iconos propios de camiones: rejilla de 24, trazo de 1,7 y un relleno suave del mismo color (duotono).
const fill = { fill: 'currentColor', stroke: 'none', opacity: 0.22 }
const solid = { fill: 'currentColor', stroke: 'none' }

const ICONS = {
  // cuadro de mandos: velocímetro
  dashboard: <>
    <path {...fill} d="M3.5 18.5a9.5 9.5 0 1 1 17 0z" />
    <path d="M3.5 18.5a9.5 9.5 0 1 1 17 0zM12 5.2V7M5.6 8.3l1.3 1.2M18.4 8.3l-1.3 1.2M4.6 14h1.8M17.6 14h1.8M12 14.6l3.6-4.4" />
    <circle {...solid} cx="12" cy="14.8" r="1.9" />
  </>,
  // seguimiento: carretera en eses hasta la chincheta
  ruta: <>
    <path {...fill} d="M17.2 2.4a4.2 4.2 0 0 1 4.2 4.2c0 3.2-4.2 6.9-4.2 6.9S13 9.8 13 6.600a4.2 4.2 0 0 1 4.200-4.200z" />
    <path d="M17.2 2.4a4.2 4.2 0 0 1 4.2 4.2c0 3.2-4.2 6.9-4.2 6.9S13 9.8 13 6.600a4.2 4.2 0 0 1 4.200-4.200z" />
    <circle {...solid} cx="17.2" cy="6.6" r="1.5" />
    <path d="M7 19.5h8a3 3 0 0 0 0-6H8.500a3 3 0 0 1 0-6H10" stroke-dasharray="2.6 2.5" />
    <circle cx="4.5" cy="19.5" r="2.2" />
  </>,
  // camioneros: conductor con gorra
  camioneros: <>
    <path {...fill} d="M3.5 21.5c0-4.2 3.6-6.300 8.5-6.300s8.500 2.100 8.500 6.300zM7 8.500C6.500 1.500 17.500 1.500 17 8.500z" />
    <path d="M3.5 21.5c0-4.2 3.6-6.300 8.5-6.300s8.500 2.100 8.500 6.300M7 8.500C6.500 1.500 17.500 1.500 17 8.500M5.500 8.500h15M7.600 8.700v1.600a4.400 4.400 0 0 0 8.800 0V8.700M9.500 15.500l2.500 2.800 2.500-2.800" />
    <circle {...solid} cx="12" cy="5.6" r="1.2" />
  </>,
  // envíos: cajas sobre un palé
  envios: <>
    <path {...fill} d="M3.5 10h8v8h-8zM12.500 10h8v8h-8zM8 2.500h8V10H8z" />
    <path d="M3.5 10h8v8h-8zM12.500 10h8v8h-8zM8 2.500h8V10H8zM12 2.500v2.800M7.500 10v2.800M16.500 10v2.800M2 18.500h20M4 18.500v3M12 18.500v3M20 18.500v3" />
  </>,
  // bitácora: tabla de ruta con pinza
  bitacora: <>
    <rect {...fill} x="4.5" y="4" width="15" height="17.500" rx="2.500" />
    <path d="M9 4H7a2.500 2.500 0 0 0-2.500 2.500V19A2.500 2.500 0 0 0 7 21.500h10a2.500 2.500 0 0 0 2.500-2.500V6.500A2.500 2.500 0 0 0 17 4h-2M10.500 10.500h5.500M10.500 16h5.500M7 10.400l.9.900 1.500-1.800M7 15.900l.9.900 1.500-1.800" />
    <rect x="9" y="2.2" width="6" height="3.800" rx="1.400" />
  </>,
  // estadísticas: barras con tendencia
  stats: <>
    <path {...fill} d="M3.500 14h4v7h-4zM10 11h4v10h-4zM16.500 8h4v13h-4z" />
    <path d="M3.500 14h4v7h-4zM10 11h4v10h-4zM16.500 8h4v13h-4zM3.500 9.500l5.500-4 3.500 2 7-5M15.500 2.500h4v4" />
  </>,
  // ajustes: volante
  ajustes: <>
    <circle {...fill} cx="12" cy="12" r="9.500" />
    <circle cx="12" cy="12" r="9.500" />
    <circle cx="12" cy="12" r="2.700" />
    <path d="M2.700 10.200c2.700.1 5 .6 6.800 1.300M21.300 10.200c-2.700.1-5 .6-6.800 1.300M12 14.700v6.800" />
  </>,
  // tráiler de perfil
  camion: <>
    <path {...fill} d="M2 4.500h12.500V15H2zM16 7.500h3.300L22 11.400V15h-6z" />
    <path d="M4 16.800H2V4.500h12.500V15M16 16.800V7.500h3.300L22 11.400v5.400h-1M9 16.800h6M17.800 10.500h2.400" />
    <circle cx="6.500" cy="17.300" r="2.200" />
    <circle cx="18.500" cy="17.300" r="2.200" />
  </>,
  // entregas: paquete entregado
  entregado: <>
    <path {...fill} d="M11.500 2.500l8 4.200v5.800l-8 7.5-8-4.200V6.700z" />
    <path d="M10.500 19.500l-7-3.7V6.700l8-4.200 8 4.200V10M3.500 6.700l8 4.300 8-4.300M11.500 11v4.500M7.500 4.600l8 4.200" />
    <circle cx="17.500" cy="17" r="4.800" />
    <path d="M15.300 17l1.600 1.600 2.900-3" />
  </>,
  // distancia: carretera en perspectiva
  distancia: <>
    <path {...fill} d="M8 3h8l5 18H3z" />
    <path d="M8 3L3 21M16 3l5 18M12 3.500v2.500M12 9.500v3.500M12 16.500V21" />
  </>,
  // ingresos: pila de monedas
  ingresos: <>
    <path {...fill} d="M2.500 6c0-4.500 13-4.500 13 0v12c0 4.500-13 4.500-13 0z" />
    <ellipse cx="9" cy="6" rx="6.500" ry="3.200" />
    <path d="M2.500 6v12c0 4.300 13 4.300 13 0V6M2.500 10c0 4.300 13 4.300 13 0M2.500 14c0 4.300 13 4.300 13 0M19.500 5v14M19.500 5l-2 2.500M19.500 5l2 2.500" />
  </>,
}

export type IconName = keyof typeof ICONS

export const TruckIcon = ({ name }: { name: IconName }) => (
  <svg class="td-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{ICONS[name]}</svg>
)
