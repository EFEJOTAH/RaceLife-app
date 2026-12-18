import type { IconName } from './TruckIcon'

// Los apartados de camiones. El menú lo pinta TruckDashboard.
export type Tab =
  | 'dashboard' | 'panel' | 'libro' | 'seguimiento' | 'entregas' | 'despacho' | 'empresa' | 'mapa'
  | 'stats' | 'paises' | 'empresas' | 'conductor' | 'convoyes' | 'actividad' | 'perfil' | 'ajustes' | 'info'

// Solo lo que hace falta jugando solo. El resto de pantallas sigue en el código: para recuperar una, añádela aquí.
export const TABS: [Tab, IconName, string][] = [
  ['entregas', 'envios', 'Envíos'], ['libro', 'bitacora', 'Bitácora'], ['stats', 'stats', 'Estadísticas'], ['ajustes', 'ajustes', 'Ajustes'],
]
