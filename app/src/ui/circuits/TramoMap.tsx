// Mapa de teselas mínimo: arrastrar para moverse; rueda, pellizco o botones para acercar; clic para marcar.
import { useEffect, useRef, useState } from 'preact/hooks'
import type { LatLon } from '../../lib/geo'
import { createTouches } from '../../lib/touches'
import { latAt, lonAt, tileX, tileY } from '../../tramos/data'

const LAYERS = {
  satelite: ['Satélite', 'World_Imagery'],
  mapa: ['Mapa', 'World_Topo_Map'],
} as const

export interface View {
  center: LatLon
  zoom: number
}

export function TramoMap({ view, onView, waypoints, route, onPick, onRemove }: {
  view: View
  onView: (v: View) => void
  waypoints: LatLon[]
  route: LatLon[]
  onPick: (p: LatLon) => void
  onRemove: (i: number) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 600, h: 420 })
  const [layer, setLayer] = useState<keyof typeof LAYERS>('satelite')
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; moved: boolean } | null>(null)
  const [touches] = useState(createTouches)
  const spread = useRef(1)

  useEffect(() => {
    const el = box.current!
    const watch = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  const { center, zoom } = view
  const cx = tileX(center[1], zoom) * 256
  const cy = tileY(center[0], zoom) * 256
  const left = cx - size.w / 2
  const top = cy - size.h / 2
  const at = (x: number, y: number): LatLon => [latAt(y / 256, zoom), lonAt(x / 256, zoom)]
  const px = (p: LatLon) => [tileX(p[1], zoom) * 256 - left, tileY(p[0], zoom) * 256 - top]

  const zoomTo = (z: number, sx = size.w / 2, sy = size.h / 2) => {
    const next = Math.min(18, Math.max(4, z))
    if (next === zoom) return
    // el punto bajo el cursor se queda donde está
    const k = 2 ** (next - zoom)
    const nx = (left + sx) * k - (sx - size.w / 2)
    const ny = (top + sy) * k - (sy - size.h / 2)
    onView({ zoom: next, center: [latAt(ny / 256, next), lonAt(nx / 256, next)] })
  }

  const tiles = []
  for (let x = Math.floor(left / 256); x * 256 < left + size.w; x++) {
    for (let y = Math.floor(top / 256); y * 256 < top + size.h; y++) {
      if (y < 0 || y >= 2 ** zoom) continue
      const wrapped = ((x % 2 ** zoom) + 2 ** zoom) % 2 ** zoom
      tiles.push(<img key={`${layer}/${zoom}/${x}/${y}`} alt="" draggable={false} style={{ left: `${x * 256 - left}px`, top: `${y * 256 - top}px` }} src={`https://server.arcgisonline.com/ArcGIS/rest/services/${LAYERS[layer][1]}/MapServer/tile/${zoom}/${y}/${wrapped}`} />)
    }
  }

  return (
    <div
      ref={box}
      class="tramo-map"
      tabIndex={0}
      role="application"
      aria-label="Mapa para marcar el tramo. Flechas para moverte, + y − para acercar, Intro para marcar el centro."
      onPointerDown={(e) => {
        if ((e.target as Element).closest('button')) return
        e.currentTarget.setPointerCapture(e.pointerId)
        touches.down(e)
        spread.current = 1
        drag.current = { x: e.clientX, y: e.clientY, cx, cy, moved: false }
      }}
      onPointerMove={(e) => {
        const d = drag.current, pinch = touches.move(e)
        if (!d) return
        if (touches.fingers() > 1) {
          // el mapa va por niveles: cada vez que los dedos se abren o se cierran un 40 %, uno
          spread.current *= pinch?.scale ?? 1
          const step = spread.current > 1.4 ? 1 : spread.current < 1 / 1.4 ? -1 : 0
          d.moved = true
          if (!step) return
          spread.current = 1
          const r = e.currentTarget.getBoundingClientRect()
          return zoomTo(zoom + step, pinch!.x - r.left, pinch!.y - r.top)
        }
        const [dx, dy] = [e.clientX - d.x, e.clientY - d.y]
        if (Math.hypot(dx, dy) > 5) d.moved = true
        if (d.moved) onView({ zoom, center: at(d.cx - dx, d.cy - dy) })
      }}
      onPointerUp={(e) => {
        const d = drag.current, wasPinch = touches.fingers() > 1
        touches.up(e)
        if (wasPinch) { drag.current = null; return } // el dedo que queda no arrastra desde un sitio viejo
        drag.current = null
        if (!d || d.moved) return
        const r = e.currentTarget.getBoundingClientRect()
        onPick(at(left + e.clientX - r.left, top + e.clientY - r.top))
      }}
      onPointerCancel={(e) => { touches.up(e); drag.current = null }}
      onWheel={(e) => {
        e.preventDefault()
        const r = e.currentTarget.getBoundingClientRect()
        zoomTo(zoom + (e.deltaY < 0 ? 1 : -1), e.clientX - r.left, e.clientY - r.top)
      }}
      onKeyDown={(e) => {
        const move = ({ ArrowLeft: [-80, 0], ArrowRight: [80, 0], ArrowUp: [0, -80], ArrowDown: [0, 80] } as Record<string, number[]>)[e.key]
        if (move) onView({ zoom, center: at(cx + move[0], cy + move[1]) })
        else if (e.key === '+') zoomTo(zoom + 1)
        else if (e.key === '-') zoomTo(zoom - 1)
        else if (e.key === 'Enter' && e.target === e.currentTarget) onPick(center)
        else return
        e.preventDefault()
      }}
    >
      {tiles}
      <svg width={size.w} height={size.h} aria-hidden="true">
        {route.length > 1 && <polyline points={route.map((p) => px(p).join(',')).join(' ')} />}
      </svg>
      {waypoints.map((p, i) => {
        const [x, y] = px(p)
        const label = i === 0 ? 'Salida' : i === waypoints.length - 1 ? 'Meta' : String(i)
        return (
          <button key={i} class="tramo-pin" style={{ left: `${x}px`, top: `${y}px` }} title="Quitar este punto" aria-label={`Quitar ${label === 'Salida' || label === 'Meta' ? label.toLowerCase() : `punto ${label}`}`} onClick={() => onRemove(i)}>
            {label}
          </button>
        )
      })}
      <div class="tramo-zoom">
        <button aria-label="Acercar" onClick={() => zoomTo(zoom + 1)}>+</button>
        <button aria-label="Alejar" onClick={() => zoomTo(zoom - 1)}>−</button>
      </div>
      <div class="tramo-layers">
        {(Object.keys(LAYERS) as (keyof typeof LAYERS)[]).map((k) => (
          <button key={k} aria-pressed={k === layer} class={k === layer ? 'primary' : ''} onClick={() => setLayer(k)}>{LAYERS[k][0]}</button>
        ))}
      </div>
      <small class="tramo-credit">Imágenes © Esri, Maxar · carreteras © OpenStreetMap</small>
    </div>
  )
}
