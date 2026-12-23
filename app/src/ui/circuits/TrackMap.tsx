import { projectTrace } from '../../lib/trace'

const W = 320
const H = 220

/** Contorno del trazado en SVG, sin calles de fondo: funciona sin conexión. La meta va en el primer punto. */
export function TrackMap({ trace, name }: { trace?: Array<[number, number]>; name?: string }) {
  const p = trace ? projectTrace(trace, W, H) : undefined
  if (!p) return <div class="trackmap empty">Sin mapa</div>
  return (
    <figure class="trackmap">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={name ? `Trazado de ${name}` : 'Trazado del circuito'}>
        <path d={p.d} class="edge" />
        <path d={p.d} class="road" />
        <path d={p.d} class="trace" fill="none" />
        <circle cx={p.start[0]} cy={p.start[1]} r="6" class="start" />
        {/* si la meta está pegada al borde derecho, la etiqueta va a la izquierda del punto */}
        <text
          x={p.start[0] + (p.start[0] > W - 50 ? -10 : 10)}
          y={p.start[1] + 4}
          class="start-label"
          text-anchor={p.start[0] > W - 50 ? 'end' : 'start'}
        >
          META
        </text>
      </svg>
    </figure>
  )
}
