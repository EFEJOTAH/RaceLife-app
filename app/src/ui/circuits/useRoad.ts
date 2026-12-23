// La carretera real que une los puntos marcados en el mapa.
import { useEffect, useRef, useState } from 'preact/hooks'
import type { LatLon } from '../../lib/geo'
import { fetchRoads, fetchRoute } from '../../osm/client'
import type { Way } from '../../osm/types'
import { searchBounds } from '../../tramos/data'
import { routeThrough, type Route } from '../../tramos/geo'
import { reason } from '../../tramos/make'

type Box = ReturnType<typeof searchBounds>
const inside = ([south, west, north, east]: Box) => ([lat, lon]: LatLon) => lat > south && lat < north && lon > west && lon < east

/** Se busca de nuevo cada vez que cambian los puntos. `text` cuenta cómo va o por qué no hay. */
export function useRoad(waypoints: LatLon[]): { road?: Route; text: string } {
  const [state, setState] = useState<{ road?: Route; text: string }>({ text: '' })
  const known = useRef<{ box: Box; ways: Way[] }>(undefined)
  /** El servidor principal ha fallado: no se le vuelve a esperar en cada punto. */
  const down = useRef(false)

  useEffect(() => {
    let gone = false
    const show = (text: string, road?: Route) => { if (!gone) setState({ text, road }) }
    const find = async () => {
      // se vuelven a pedir las carreteras solo si algún punto se sale de lo ya descargado
      if (!known.current || !waypoints.every(inside(known.current.box))) {
        const box = searchBounds(waypoints)
        if (box[2] - box[0] > 0.3 || box[3] - box[1] > 0.4) throw new Error('Los puntos están demasiado lejos: como mucho unos 30 km.')
        show('Buscando las carreteras… (el servidor público puede tardar un minuto)')
        if (!down.current) {
          try {
            known.current = { box, ways: await fetchRoads(box, { timeoutMs: 40_000 }) }
          } catch {
            down.current = true
          }
        }
        if (down.current) {
          // si el de reserva también falla, la próxima vez se vuelve a probar el principal
          const points = await fetchRoute(waypoints).catch((e) => { down.current = false; throw e })
          return show('El servidor de carreteras principal no contesta: ruta trazada con el de reserva. No dice si es de tierra, elige el firme abajo.', { points, unpaved: false })
        }
      }
      const road = routeThrough(known.current!.ways, waypoints)
      show(road ? '' : 'No hay carretera que una esos puntos. Acércalos o marca alguno intermedio.', road)
    }
    show('')
    if (waypoints.length > 1) void find().catch((e) => show(reason(e)))
    return () => { gone = true }
  }, [waypoints])
  return state
}
