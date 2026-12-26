import { useState } from 'preact/hooks'
import { cropGeometry, MAX_ZOOM, type Adjust } from '../../lib/crop'
import { createTouches } from '../../lib/touches'

/** Lado del marco en px: el recorte final se calcula con este mismo tamaño (ver cropSquare). */
export const FRAME = 168
const STEP = 8 // píxeles por pulsación de flecha

/** Marco redondo para encuadrar una foto: se arrastra, se amplía con el deslizador, la rueda o dos dedos y se mueve con las flechas. */
export function PhotoAdjust({ src, adjust, onChange }: { src: string; adjust: Adjust; onChange: (a: Adjust) => void }) {
  const [nat, setNat] = useState<{ w: number; h: number }>()
  const [touches] = useState(createTouches)
  const g = nat ? cropGeometry(nat.w, nat.h, FRAME, adjust) : undefined

  // todo cambio pasa por la geometría: el desplazamiento queda siempre dentro de lo que cubre la imagen
  const set = (a: Partial<Adjust>) => {
    if (!nat) return
    const c = cropGeometry(nat.w, nat.h, FRAME, { ...adjust, ...a })
    onChange({ zoom: c.zoom, dx: c.dx, dy: c.dy })
  }

  return (
    <div class="photo-adjust">
      <div
        class="photo-frame"
        style={{ width: `${FRAME}px`, height: `${FRAME}px` }}
        tabIndex={0}
        role="img"
        aria-label="Encuadre de la foto: arrastra para moverla, flechas para ajustar"
        onPointerDown={(e) => {
          if (!g) return
          ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
          touches.down(e)
        }}
        onPointerMove={(e) => {
          const m = touches.move(e)
          if (m && g) set({ dx: g.dx + m.dx, dy: g.dy + m.dy, zoom: g.zoom * m.scale })
        }}
        onPointerUp={touches.up}
        onPointerCancel={touches.up}
        onWheel={(e) => {
          e.preventDefault()
          set({ zoom: (g?.zoom ?? 1) - e.deltaY * 0.002 })
        }}
        onKeyDown={(e) => {
          const move: Record<string, [number, number]> = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] }
          const m = move[e.key]
          if (m && g) {
            e.preventDefault()
            set({ dx: g.dx + m[0], dy: g.dy + m[1] })
          }
        }}
      >
        <img
          src={src}
          alt=""
          draggable={false}
          onLoad={(e) => {
            const i = e.currentTarget as HTMLImageElement
            setNat({ w: i.naturalWidth, h: i.naturalHeight })
          }}
          style={nat && g ? { width: `${nat.w * g.scale}px`, height: `${nat.h * g.scale}px`, left: `${FRAME / 2 - (nat.w * g.scale) / 2 + g.dx}px`, top: `${FRAME / 2 - (nat.h * g.scale) / 2 + g.dy}px` } : undefined}
        />
      </div>
      <label class="zoom-field">Zoom
        <input type="range" min="1" max={MAX_ZOOM} step="0.01" value={g?.zoom ?? 1} aria-label="Zoom de la foto" onInput={(e) => set({ zoom: Number((e.currentTarget as HTMLInputElement).value) })} />
      </label>
    </div>
  )
}
