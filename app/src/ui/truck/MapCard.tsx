// El mapa del juego con tu camión en el centro, la ruta que llevas, el destino y los camiones de otros.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import { cityNames, cityPos } from '../../truck/destination'
import { gameMapUrl, mapOffset, toLatLon } from '../../truck/gameMap'
import { EVENT_LABEL, type Delivery, type Point, type TruckGame } from '../../truck/logbook'
import { ONLINE_SERVERS, useOnline, type Other } from '../../truck/online'
import { readRecord, readText, writeLocal, writeText } from '../../lib/store'
import type { View } from './truckShared'

type LatLon = [lat: number, lon: number]

const MIN_ZOOM = 4
const MAX_ZOOM = 13
/** Lo que se puede deslizar el mapa antes de volver a centrarlo; el iframe sobresale 260 px por cada lado (CSS). */
const SLIDE_PX = 190

/**
 * El mapa del juego. Entre muestra y muestra se desliza con CSS, que es fluido; la página de dentro solo se recentra
 * (con location.replace, para no llenar el historial) al acercarse al borde o al cambiar el zoom.
 */
function GameMap({ at: [lat, lon], zoom }: { at: LatLon; zoom: number }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [first] = useState(() => gameMapUrl(lat, lon, zoom))
  const anchor = useRef({ lat, lon, zoom })
  useEffect(() => {
    const el = frame.current
    if (!el) return
    const a = anchor.current
    const [x, y] = mapOffset([a.lat, a.lon], [lat, lon], zoom)
    if (a.zoom === zoom && Math.abs(x) < SLIDE_PX && Math.abs(y) < SLIDE_PX) {
      el.style.transition = 'transform .25s linear'
      el.style.transform = `translate(${-x}px, ${-y}px)`
      return
    }
    anchor.current = { lat, lon, zoom }
    el.contentWindow?.location.replace(gameMapUrl(lat, lon, zoom))
    // un momento para que el mapa de dentro pinte el centro nuevo antes de quitar el desplazamiento
    const t = setTimeout(() => { el.style.transition = 'none'; el.style.transform = '' }, 60)
    return () => clearTimeout(t)
  }, [lat, lon, zoom])
  return <iframe ref={frame} src={first} title="Mapa del juego" referrerpolicy="no-referrer" sandbox="allow-scripts allow-same-origin" />
}

/** El zoom más cercano con el que el camión y el destino caben en un mapa de `w`×`h` píxeles. */
export function fitZoom(game: TruckGame, from: Point, to: Point, w: number, h: number): number {
  const a = toLatLon(game, ...from)
  const b = toLatLon(game, ...to)
  for (let z = MAX_ZOOM; z > MIN_ZOOM; z--) {
    const [dx, dy] = mapOffset(a, b, z)
    if (Math.abs(dx) < w / 2 - 70 && Math.abs(dy) < h / 2 - 70) return z
  }
  return MIN_ZOOM
}

interface Destination { name: string; pos: Point }

/** Lo que se dibuja encima del mapa. El origen es el camión, que siempre está en el centro. */
function Overlay({ game, at, zoom, route, others, dest }: { game: TruckGame; at: LatLon; zoom: number; route: Point[]; others: Other[]; dest?: Destination }) {
  const px = (x: number, z: number) => mapOffset(at, toLatLon(game, x, z), zoom).map(Math.round) as Point
  const [dx, dy] = dest ? px(...dest.pos) : [0, 0]
  return (
    <svg class="td-gps" width="2" height="2" aria-hidden="true">
      {dest && (
        <g>
          <line x1="0" y1="0" x2={dx} y2={dy} class="td-guide" />
          <g transform={`translate(${dx} ${dy})`} class="td-dest">
            <circle r="9" />
            <path d="M-3 5v-10h7l-1.500 2.500 1.500 2.500h-7" />
            <text y="-16">{dest.name}</text>
          </g>
        </g>
      )}
      {route.length > 1 && <polyline points={route.map((p) => px(...p).join(',')).join(' ')} class="td-trail" />}
      {others.map((o, i) => {
        const [x, y] = px(o.x, o.z)
        return Math.abs(x) < 1400 && Math.abs(y) < 1000 && <circle key={i} cx={x} cy={y} r="4.5" class="td-other" />
      })}
    </svg>
  )
}

const Pin = () => (
  <span class="td-pin" aria-hidden="true">
    <svg viewBox="0 0 48 60">
      <path class="lime" d="M24 58.5C24 58.5 3 38 3 23a21 21 0 0 1 42 0c0 15-21 35.5-21 35.5z" stroke="#10140a" stroke-width="2.5" stroke-linejoin="round" />
      <path d="M14.5 12a4 4 0 0 1 4-4h11a4 4 0 0 1 4 4v20.500h-19zM15.500 32h4v4h-4zM28.500 32h4v4h-4zM10.500 14h2.500v7h-2.500zM35 14h2.500v7H35z" fill="#fff" />
      <path class="lime" d="M17.500 12.500h13v8.500h-13zM19 24.200h10v1.600h-10zM19 27.200h10v1.600h-10z" />
    </svg>
  </span>
)

export function MapCard({ view, at, children }: { view: View; at?: LatLon; children: ComponentChildren }) {
  const { game, demo, sample, job } = view
  const card = useRef<HTMLElement>(null)
  // con camión el mapa va fijado a él: si se arrastrara o se hiciera zoom dentro, el marcador se quedaría en otro sitio
  const [zoom, setZoom] = useState(10)
  // el juego no manda el GPS que marcas a mano: se elige aquí la ciudad y manda sobre la del encargo
  const [manual, setManual] = useState(() => readText('racelife.truck.dest') ?? '')
  const [online, setOnline] = useState(() => readText('racelife.truck.online') === '1')
  const [servers, setServers] = useState(() => readRecord<number>('racelife.truck.servers'))
  const server = servers[game] ?? ONLINE_SERVERS[game][0][0]
  const { others, error } = useOnline(online && !demo, server, sample)

  const pickManual = (city: string) => { setManual(city); writeText('racelife.truck.dest', city) }
  const pickOnline = (on: boolean) => { setOnline(on); writeText('racelife.truck.online', on ? '1' : '0') }
  const pickServer = (id: number) => {
    const next = { ...servers, [game]: id }
    setServers(next)
    writeLocal('racelife.truck.servers', next)
  }

  const name = manual && cityPos(game, manual) ? manual : job?.info.to
  const pos = !demo && name ? cityPos(game, name) : undefined
  const dest = name && pos ? { name, pos } : undefined
  const center: LatLon = at ?? (game === 'ATS' ? [38.5, -114] : [48.5, 9])
  const showBoth = () => sample && dest && setZoom(fitZoom(game, [sample.x, sample.z], dest.pos, card.current!.clientWidth, card.current!.clientHeight))
  return (
    <section ref={card} class={`td-mapcard${at ? ' follow' : ''}`}>
      <GameMap key={game} at={center} zoom={at ? zoom : MIN_ZOOM} />
      {at && (
        <>
          <Overlay game={game} at={at} zoom={zoom} route={job?.route ?? []} others={others} dest={dest} />
          <Pin />
          {!demo && (
            <div class="td-tools">
              <div class="td-tool">
                <label>Destino <input list="td-cities" value={manual} placeholder={job?.info.to || 'Ciudad'} onChange={(e) => pickManual(e.currentTarget.value)} /></label>
                <datalist id="td-cities">{cityNames(game).map((c) => <option key={c} value={c} />)}</datalist>
                {manual && <button type="button" onClick={() => pickManual('')}>Quitar</button>}
              </div>
              <div class="td-tool">
                <label><input type="checkbox" checked={online} onChange={(e) => pickOnline(e.currentTarget.checked)} /> Camiones online</label>
                {online && (
                  <>
                    <select aria-label="Servidor de TruckersMP" value={server} onChange={(e) => pickServer(Number(e.currentTarget.value))}>
                      {ONLINE_SERVERS[game].map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                    </select>
                    <small role="status">{error || `${others.length} cerca`}</small>
                  </>
                )}
              </div>
            </div>
          )}
          <div class="td-zoom">
            <button type="button" aria-label="Acercar" disabled={zoom >= MAX_ZOOM} onClick={() => setZoom(zoom + 1)}>+</button>
            {dest && <button type="button" aria-label="Ver el camión y el destino" title="Ver el camión y el destino" onClick={showBoth}>⤢</button>}
            <button type="button" aria-label="Alejar" disabled={zoom <= MIN_ZOOM} onClick={() => setZoom(zoom - 1)}>−</button>
          </div>
        </>
      )}
      {children}
      <small class="td-attr">Mapa: © Trucker Mudgeon</small>
    </section>
  )
}

/** Centro y zoom con los que caben todos los puntos en `w`×`h` píxeles, dejando margen para los nombres. */
export function frameRoute(points: LatLon[], w: number, h: number): { at: LatLon; zoom: number } {
  const lats = points.map(([lat]) => lat)
  const lons = points.map(([, lon]) => lon)
  const low: LatLon = [Math.min(...lats), Math.min(...lons)]
  const high: LatLon = [Math.max(...lats), Math.max(...lons)]
  const [dx, dy] = mapOffset(low, high, 0).map(Math.abs)
  const zoom = Math.log2(Math.min((w - 140) / (dx || 1e-9), (h - 110) / (dy || 1e-9)))
  return { at: [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2], zoom: Math.min(12, Math.max(2, Math.floor(zoom * 100) / 100)) }
}

/** El recorrido de una entrega sobre el mapa del juego. Si no se grabó, la línea recta entre las dos ciudades. */
export function RouteMap({ d }: { d: Delivery }) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<[w: number, h: number]>()
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([e]) => setSize([Math.round(e.contentRect.width), Math.round(e.contentRect.height)]))
    if (box.current) watch.observe(box.current)
    return () => watch.disconnect()
  }, [])
  const recorded = d.route.length > 1
  const points = recorded ? d.route : [cityPos(d.game, d.from), cityPos(d.game, d.to)].filter((p): p is Point => !!p)
  if (points.length < 2) return null
  const geo = points.map(([x, z]) => toLatLon(d.game, x, z))
  const frame = size && frameRoute(geo, ...size)
  const px = (p: LatLon) => mapOffset(frame!.at, p, frame!.zoom)
  return (
    <div ref={box} class="td-mapcard follow tk-route" role="img" aria-label={`Recorrido de ${d.from || 'la salida'} a ${d.to || 'la llegada'}`}>
      {frame && (
        <>
          <GameMap at={frame.at} zoom={frame.zoom} />
          <svg class="td-gps" width="2" height="2">
            <polyline points={geo.map((p) => px(p).join(',')).join(' ')} class={recorded ? 'td-trail' : 'td-guide'} />
            {d.events?.map(([x, z, kind], i) => {
              const [cx, cy] = px(toLatLon(d.game, x, z))
              return <circle key={i} class={kind === 'fine' ? 'truck-ev fine' : 'truck-ev'} cx={cx} cy={cy} r="5"><title>{EVENT_LABEL[kind]}</title></circle>
            })}
            {([[geo[0], d.from], [geo[geo.length - 1], d.to]] as const).map(([p, name], i) => (
              <g key={i} class="td-dest" transform={`translate(${px(p).join(' ')})`}><circle r="8" /><text y="-15">{name}</text></g>
            ))}
          </svg>
        </>
      )}
      <small class="td-attr">Mapa: © Trucker Mudgeon</small>
    </div>
  )
}
