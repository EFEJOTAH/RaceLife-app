import type { Game } from './types'

const SAFETY = 'Descarga solo desde estos sitios y evita instaladores .exe que se hagan pasar por mods.'

// Las guías solo dicen lo que está comprobado en las páginas oficiales o en varias fuentes (2026-11-17).
// Lo que no se pudo confirmar va marcado «por confirmar».
export const GAMES: readonly Game[] = [
  {
    id: 'ac',
    name: 'Assetto Corsa',
    support: 'full',
    supportNote: 'Admite mods completos: coches, circuitos, aplicaciones y más.',
    steps: [
      'Instala Content Manager, el gestor de la comunidad (assettocorsa.club; la versión Lite es gratuita), si aún no lo tienes.',
      'Abre un sitio de la lista con «Abrir sitio», elige un mod y descarga el archivo (ZIP, RAR o 7z).',
      'Arrastra el archivo a la ventana de Content Manager, mira lo que detecta y pulsa «Instalar».',
      'Abre el juego desde Content Manager y comprueba que el mod aparece.',
    ],
    notices: [SAFETY, 'La instalación automática desde RaceLife no está disponible para este juego: se instala con Content Manager.'],
  },
  {
    id: 'ace',
    name: 'Assetto Corsa Evo',
    support: 'cars-only',
    supportNote: 'Mods de la comunidad en desarrollo: sobre todo coches, aplicaciones y ajustes gráficos.',
    steps: [
      'Abre el foro de mods de Evo con «Abrir sitio» y elige un mod: cada autor explica cómo instalarlo.',
      'Los coches suelen venir en archivos .kspkg que van a la carpeta Saved Games\\ACE (por confirmar con la web oficial de Kunos).',
      'Abre el juego y busca el mod; si no aparece, relee las instrucciones del autor y la versión del juego que pide.',
    ],
    notices: [SAFETY, 'El juego está en acceso anticipado y esto cambia rápido: la información procede de fuentes no oficiales y está por confirmar.'],
  },
  {
    id: 'acr',
    name: 'Assetto Corsa Rally',
    support: 'liveries-only',
    supportNote: 'De momento solo admite pinturas personalizadas, no mods completos.',
    steps: [
      'Por ahora el juego solo admite pinturas personalizadas, no mods completos.',
      'Es el primer paso de un soporte de mods más amplio; no hay confirmado qué vendrá después.',
      'Mira las novedades oficiales del juego en Steam y desconfía de webs que ofrezcan mods completos.',
    ],
    notices: [SAFETY],
  },
  {
    id: 'beamng',
    name: 'BeamNG.drive',
    support: 'full',
    supportNote: 'Admite mods completos desde su repositorio oficial.',
    steps: [
      'Abre el repositorio oficial con «Abrir sitio» y elige un mod.',
      'Con el juego instalado en ese PC, pulsa «Subscribe»: se abre el juego y el mod se descarga allí. También puedes descargar el ZIP.',
      'Si descargas el ZIP, no lo descomprimas: copia el ZIP tal cual a la carpeta «mods» de tu carpeta de usuario de BeamNG (la ruta exacta, por confirmar).',
      'Comprueba el mod en el gestor de mods del juego. No acumules demasiados a la vez: pueden chocar entre sí.',
    ],
    notices: [SAFETY, 'Mira la fecha del mod: los antiguos fallan más tras las actualizaciones.'],
  },
  {
    id: 'ets2',
    name: 'Euro Truck Simulator 2',
    support: 'full',
    supportNote: 'Admite mods completos, sobre todo desde Steam Workshop.',
    steps: [
      'Abre el Steam Workshop con «Abrir sitio», elige un mod y pulsa «Suscribirse».',
      'Si es un archivo .scs o .zip, cópialo a la carpeta «mod» de Documentos\\Euro Truck Simulator 2 (por confirmar).',
      'Activa el mod en el gestor de mods del juego antes de cargar el perfil.',
      'Los mods no se actualizan solos: tras actualizar el juego, mira si el autor publicó una versión nueva.',
    ],
    notices: [SAFETY, 'Lee la descripción del mod: no todos son compatibles con la última versión del juego.'],
  },
  {
    id: 'rbr',
    name: 'Richard Burns Rally',
    support: 'full',
    supportNote: 'Admite mods completos. Con RallySimFans, los coches y los tramos se instalan desde su propio lanzador.',
    steps: [
      'Coches y tramos: abre el lanzador de RallySimFans (rallysimfans.hu) y descárgalos desde él; los pone solo en su sitio.',
      'Reglajes (.lsp) y repeticiones (.rpl) sueltos: elígelos abajo, en «Instalar desde un archivo».',
      'Los reglajes van en la carpeta de tu coche dentro de SavedGames; las repeticiones, en la carpeta Replays del juego.',
      'Para mods en ZIP o 7z (skins, sonidos, copiloto) sigue las instrucciones del autor: suelen descomprimirse en la carpeta del juego.',
    ],
    notices: [SAFETY, 'Haz una copia de lo que vayas a sustituir: un mod mal puesto puede impedir que el juego arranque.'],
  },
]
