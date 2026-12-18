// El camión y su remolque dibujados de perfil: cabina de la marca, remolque del tipo que toca, con la empresa y la carga.
import { cabFor, companyColor, type TrailerKind } from '../../truck/look'

const Wheel = ({ x }: { x: number }) => (
  <g>
    <circle cx={x} cy="150" r="21" fill="#07090a" stroke="#44494b" stroke-width="2" />
    <circle cx={x} cy="150" r="10" fill="#9aa1a4" />
    <circle cx={x} cy="150" r="4" fill="#3a3f41" />
  </g>
)

function Cab({ shape, color, label }: { shape: 'europea' | 'americana'; color: string; label: string }) {
  const size = label.length > 9 ? 9 : 13
  return shape === 'europea' ? (
    <g>
      <path d="M8 142V34q0-18 18-20l84-8q22-2 22 18v118z" fill={color} stroke="#0008" stroke-width="1.5" />
      <path d="M16 38q0-9 9-10l58-6q9-1 9 8v36H16z" fill="#1d2b30" />
      <path d="M22 36l22-9-22 36z" fill="#fff" opacity="0.14" />
      <path d="M94 22v120" stroke="#0005" stroke-width="1.5" />
      <rect x="8" y="112" width="40" height="22" rx="4" fill="#111517" />
      <rect x="11" y="100" width="16" height="7" rx="3" fill="#ffe9a3" />
      <text x="56" y="92" text-anchor="middle" font-size={size} font-weight="700" letter-spacing="1" fill="#fff" stroke="#000" stroke-width="2.5" paint-order="stroke">{label}</text>
    </g>
  ) : (
    <g>
      <path d="M4 142V88q0-10 10-11l52-6 8-49q2-10 12-10h38q10 0 10 10v120z" fill={color} stroke="#0008" stroke-width="1.5" />
      <path d="M82 28h34v42H76z" fill="#1d2b30" />
      <rect x="4" y="86" width="12" height="46" rx="3" fill="#c9ced3" />
      <rect x="20" y="86" width="9" height="7" rx="3" fill="#ffe9a3" />
      <rect x="124" y="2" width="7" height="86" rx="3" fill="#c9ced3" />
      <text x="82" y="102" text-anchor="middle" font-size={Math.min(size, 11)} font-weight="700" fill="#fff" stroke="#000" stroke-width="2.5" paint-order="stroke">{label}</text>
    </g>
  )
}

function Body({ kind, color }: { kind: TrailerKind; color: string }) {
  const deck = <rect x="150" y="116" width="404" height="14" rx="3" fill="#3a3f41" />
  switch (kind) {
    case 'cisterna':
      return <g>{deck}<rect x="156" y="28" width="392" height="92" rx="46" fill="#cfd5d8" stroke="#7c8385" stroke-width="2" /><rect x="156" y="66" width="392" height="18" fill={color} /><path d="M270 28v92M434 28v92" stroke="#7c8385" stroke-width="2" /></g>
    case 'plataforma':
      return <g>{deck}{[175, 295, 415].map((x) => <rect key={x} x={x} y="56" width="108" height="60" rx="8" fill={color} stroke="#0008" stroke-width="2" />)}</g>
    case 'madera':
      return <g>{deck}{[170, 300, 430, 544].map((x) => <rect key={x} x={x} y="34" width="7" height="84" fill="#7c8385" />)}{[46, 70, 94].map((y) => <rect key={y} x="162" y={y} width="390" height="22" rx="11" fill="#8a5a2b" stroke="#4d3015" stroke-width="2" />)}</g>
    case 'volquete':
      return <g>{deck}<path d="M154 34h398l-26 84H184z" fill={color} stroke="#0008" stroke-width="2" /><path d="M158 34q100-34 195-8t195 8z" fill="#b08d57" /></g>
    case 'gondola':
      return <g><path d="M150 96h64v42h270v-42h70v34h-50v28H200v-28h-50z" fill="#3a3f41" /><path d="M236 138V92h100V44h88v48h40v46z" fill="#e7a615" stroke="#0008" stroke-width="2" /><rect x="350" y="56" width="58" height="30" fill="#1d2b30" /></g>
    case 'coches':
      return <g>{deck}<path d="M152 30h402M152 116V30M554 116V30M352 116V30" stroke="#7c8385" stroke-width="5" fill="none" />{[[176, 0], [366, 0], [176, 64], [366, 64]].map(([x, y], i) => <path key={i} d={`M${x} ${52 + y}v-18l28-4 26-18h58l30 20 30 4v16z`} fill={i % 2 ? '#e4e7ea' : color} stroke="#0008" stroke-width="1.5" />)}</g>
    case 'contenedor':
      return <g>{deck}<rect x="156" y="14" width="394" height="104" rx="3" fill={color} stroke="#0008" stroke-width="2" />{Array.from({ length: 15 }, (_, i) => <path key={i} d={`M${180 + i * 25} 20v92`} stroke="#0004" stroke-width="3" />)}</g>
    case 'frigo':
      return <g>{deck}<rect x="156" y="6" width="398" height="114" rx="6" fill="#f2f4f4" stroke="#7c8385" stroke-width="2" /><rect x="156" y="96" width="398" height="18" fill={color} /><rect x="138" y="22" width="22" height="50" rx="5" fill="#9aa1a4" /></g>
    default:
      return <g>{deck}<rect x="156" y="6" width="398" height="114" rx="6" fill={color} stroke="#0008" stroke-width="2" />{[236, 316, 396, 476].map((x) => <path key={x} d={`M${x} 10v106`} stroke="#0003" stroke-width="2" />)}</g>
  }
}

export function TruckArt({ truck, game, trailer, company, cargo, pct }: {
  truck: string
  game: 'ETS2' | 'ATS'
  /** Sin remolque (no hay encargo) se dibuja solo la cabeza tractora. */
  trailer?: TrailerKind
  company: string
  cargo: string
  pct: number
}) {
  const cab = cabFor(truck, game)
  const color = company ? companyColor(company) : '#34666a'
  return (
    <svg class="td-truck" viewBox="0 -6 562 182" role="img" aria-label={[truck || 'Camión', trailer && `remolque ${trailer}`, company, cargo, `${pct} %`].filter(Boolean).join(', ')}>
      <rect x="10" y="130" width={trailer ? 540 : 200} height="12" rx="5" fill="#2a2f31" />
      {trailer ? (
        <>
          <Body kind={trailer} color={color} />
          <g text-anchor="middle" fill="#fff" stroke="#000" stroke-width="3.5" paint-order="stroke" font-weight="700">
            <text x="356" y="56" font-size="24" letter-spacing="1">{company.toUpperCase().slice(0, 24)}</text>
            <text x="356" y="84" font-size="16" font-weight="500">{cargo.slice(0, 32)}</text>
          </g>
        </>
      ) : (
        <text x="372" y="86" text-anchor="middle" fill="#8b9092" font-size="18">Sin remolque</text>
      )}
      <Cab {...cab} />
      {[46, 148, 196, ...(trailer ? [430, 476, 522] : [])].map((x) => <Wheel key={x} x={x} />)}
      {trailer && (
        <g>
          <rect x="222" y="160" width="180" height="10" rx="5" fill="#202324" />
          <rect x="222" y="160" width={(180 * pct) / 100} height="10" rx="5" fill="#5fd9dc" />
          <text x="312" y="154" text-anchor="middle" fill="#5fd9dc" font-size="17" font-weight="600">{pct}%</text>
        </g>
      )}
    </svg>
  )
}
