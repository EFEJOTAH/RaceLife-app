// Piezas dibujadas del cuadro del camión: los dos diales, los testigos y las filas de la pantalla central.
type Pt = [number, number]

export const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b)
const round1 = (n: number) => Math.round(n * 10) / 10

const polar = (cx: number, cy: number, r: number, deg: number): Pt => {
  const a = (deg * Math.PI) / 180
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)]
}
function arc(cx: number, cy: number, r: number, from: number, to: number): string {
  const [x0, y0] = polar(cx, cy, r, from)
  const [x1, y1] = polar(cx, cy, r, to)
  return `M${round1(x0)} ${round1(y0)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${round1(x1)} ${round1(y1)}`
}
/** Los dos diales abren por abajo: el 0 a 135° (abajo a la izquierda) y el máximo a 405° (abajo a la derecha). */
const START = 135
const END = 405
const angle = (v: number, max: number) => START + (clamp(v, 0, max) / max) * (END - START)

interface DialProps { cx: number; cy: number; r: number; value: number }

const Numeral = ({ cx, cy, r, value, max }: DialProps & { max: number }) => {
  const [x, y] = polar(cx, cy, r, angle(value, max))
  return <text x={x} y={y + 10} class="cl-num" text-anchor="middle">{value}</text>
}

export function SpeedDial({ cx, cy, r, value, max, over }: DialProps & { max: number; over: boolean }) {
  const at = angle(value, max)
  const [kx, ky] = polar(cx, cy, r, at)
  const ticks = Array.from({ length: max / 10 + 1 }, (_, i) => i * 10)
  return (
    <g>
      <path d={arc(cx, cy, r, START, END)} class="cl-track" />
      {value > 0.5 && <path d={arc(cx, cy, r, START, at)} class={`cl-lit${over ? ' over' : ''}`} />}
      {ticks.map((x) => {
        const big = x % 20 === 0
        const [x0, y0] = polar(cx, cy, r - 30, angle(x, max))
        const [x1, y1] = polar(cx, cy, r - (big ? 48 : 40), angle(x, max))
        return (
          <g key={x}>
            <line x1={x0} y1={y0} x2={x1} y2={y1} class={big ? 'cl-tick big' : 'cl-tick'} />
            {big && <Numeral cx={cx} cy={cy} r={r - 74} value={x} max={max} />}
          </g>
        )
      })}
      <circle cx={kx} cy={ky} r="17" class={`cl-knob${over ? ' over' : ''}`} />
    </g>
  )
}

const RPM_MAX = 25
const RPM_RED = 22

/** Cuentavueltas de segmentos, en cientos de revoluciones: uno cada 50 rpm. */
export function RpmDial({ cx, cy, r, value }: DialProps) {
  return (
    <g>
      {Array.from({ length: RPM_MAX * 2 + 1 }, (_, i) => {
        const x = i / 2
        const [x0, y0] = polar(cx, cy, r - 26, angle(x, RPM_MAX))
        const [x1, y1] = polar(cx, cy, r + 14, angle(x, RPM_MAX))
        const lit = value > 0.2 && x <= value + 0.01
        return <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} class={`cl-seg${lit ? (x >= RPM_RED ? ' hot' : ' lit') : ''}`} />
      })}
      {[0, 5, 10, 15, 20, 25].map((x) => <Numeral key={x} cx={cx} cy={cy} r={r - 62} value={x} max={RPM_MAX} />)}
    </g>
  )
}

const LAMPS = {
  left: 'M14 5 5 12l9 7v-4.500h5v-5h-5z',
  right: 'M10 5l9 7-9 7v-4.500H5v-5h5z',
  low: 'M4 8c6-1 9 0 11 4s-2 6-6 6c-3 0-4-2-5-5zM16 9h5M16 12h5M16 15h5',
  high: 'M4 8c6-1 9 0 11 4s-2 6-6 6c-3 0-4-2-5-5zM16 7h5M16 10h5M16 13h5M16 16h5',
  park: 'M3 12h4M17 12h4M12 5v14M12 8a4 4 0 100 8',
  hazard: 'M12 4 3 20h18zM12 10v4.500M12 17v.5',
  beacon: 'M8 18h8v-5a4 4 0 00-8 0zM5 18h14M12 3v3M4.500 6.500l2 2M19.500 6.500l-2 2',
  wipers: 'M3 19 19 8M3 19l8-3M7 12l7-4',
  hand: 'M12 3a9 9 0 100 18 9 9 0 000-18zM9.500 16.500v-9h3.500a2.700 2.700 0 010 5.400H9.500',
  cruise: 'M4 17a8 8 0 1116 0M12 17l4-6M7 17h1M16 17h1',
  retarder: 'M4 6h16M4 12h12M4 18h8',
  reverse: 'M12 3v14M6 11l6 6 6-6M5 21h14',
}
export type LampId = keyof typeof LAMPS

/** Un testigo; `tone` es su color encendido (green, blue, amber, red) y si parpadea (blink). */
export function Lamp({ id, x, y, size, on, tone, label }: { id: LampId; x: number; y: number; size: number; on?: boolean; tone: string; label: string }) {
  return (
    <svg x={x} y={y} width={size} height={size} viewBox="0 0 24 24" class={`cl-ico ${tone}${on ? ' on' : ''}`} role="img" aria-label={`${label}: ${on ? 'encendido' : 'apagado'}`}>
      <title>{label}</title>
      <path d={LAMPS[id]} />
    </svg>
  )
}

/** La pantalla central va de x = 654 a x = 946. */
const LEFT = 654
const RIGHT = 946

export function Row({ y, label, text, size, warn, left = LEFT }: { y: number; label: string; text: string; size?: number; warn?: boolean; left?: number }) {
  return (
    <g>
      <text x={left} y={y} class="cl-l" font-size={size}>{label}</text>
      <text x={RIGHT} y={y} class={`cl-v${warn ? ' warn' : ''}`} text-anchor="end" font-size={size && size + 3}>{text}</text>
    </g>
  )
}

/** Una fila con su nivel en barra debajo (`share` de 0 a 1). */
export function Level({ y, label, text, share, warn }: { y: number; label: string; text: string; share: number; warn?: boolean }) {
  const width = RIGHT - LEFT
  return (
    <g>
      <Row y={y} label={label} text={text} warn={warn} />
      <rect x={LEFT} y={y + 10} width={width} height="7" rx="3.5" class="cl-bar" />
      <rect x={LEFT} y={y + 10} width={clamp(share, 0, 1) * width} height="7" rx="3.5" class={`cl-bar on${warn ? ' warn' : ''}`} />
    </g>
  )
}
