/** La pegatina de nivel, dibujada a mano para no depender de fuentes del sistema. */

/** Números góticos de la pegatina de nivel: caja de 50 de ancho acabada en punta, con huecos en rombo. */
export const DIGITS: string[] = [
  'M0 0H50V96L25 110L0 96ZM20 30L30 22V74L20 82Z',
  'M8 12L34 0H40V90L50 96L25 110L0 96L16 88V30L8 34Z',
  'M0 0H50V46L20 72V84L50 66V96L25 110L0 96V62L30 36V14L20 20V42L0 30Z',
  'M0 0H50V40L40 50L50 60V96L25 110L0 96V70L20 58V86L30 80V60L12 50L30 40V14L20 20V42L0 30Z',
  'M0 0H20V42L30 36V0H50V96L40 110L30 96V66L0 52Z',
  'M0 0H50V24H20V40L30 34L50 48V96L25 110L0 96V74L20 62V86L30 80V58L20 64L0 52Z',
  'M0 0H50V24L30 36V14L20 20V52L30 42L50 56V96L25 110L0 96ZM20 66L30 60V86L20 92Z',
  'M0 0H50V36L34 110L14 98L30 14L20 20V30L0 42Z',
  'M0 0H50V40L40 50L50 60V96L25 110L0 96V60L10 50L0 40ZM20 18L30 12V32L20 38ZM20 66L30 60V86L20 92Z',
  'M0 0H50V96L25 110L0 96V84L20 72V96L30 90V58L20 68L0 54ZM20 18L30 12V40L20 46Z',
]

/** Un hexágono por cifra, como en las pegatinas de nivel de los juegos de rally. */
const CELL = 70

/** Pegatina troquelada con tu nivel: hexágonos negros con púas, tejadillo blanco, cifras rosas y brillo. */
export function LevelSticker({ level, ...place }: { level: number; x?: number; y?: number; width?: number; height?: number }) {
  const digits = [...String(level)].map(Number)
  const w = digits.length * CELL
  const cells = digits.map((_, i) => i * CELL)
  const seams = cells.slice(1)
  const frame = cells.map((x) => `M${x + 35} 0L${x + 70} 20V130L${x + 35} 150L${x} 130V20Z`).join('')
  // púas en cada pico y a los lados, y un rombo suelto entre dos picos
  const thorns = cells.map((x) => `M${x + 29} 6L${x + 35} -22L${x + 41} 6ZM${x + 29} 144L${x + 35} 172L${x + 41} 144Z`).join('')
    + `M4 68L-20 75L4 82ZM${w - 4} 68L${w + 20} 75L${w - 4} 82Z`
    + seams.map((x) => `M${x} -16L${x + 7} -5L${x} 6L${x - 7} -5ZM${x} 144L${x + 7} 155L${x} 166L${x - 7} 155Z`).join('')
  const outline = frame + thorns
  return (
    <svg {...place} class="lvl" viewBox={`-34 -36 ${w + 68} 222`} role="img" aria-label={`Nivel ${level}`}>
      <defs>
        <linearGradient id="lvl-pink" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#ff0f58" />
          <stop offset="1" stop-color="#e8004a" />
        </linearGradient>
        <clipPath id="lvl-clip"><path d={frame} /></clipPath>
      </defs>
      <path class="lvl-cut" d={outline} />
      <path class="lvl-frame" d={outline} />
      {cells.map((x) => <path key={x} class="lvl-roof" d={`M${x + 13} 25L${x + 35} 12L${x + 57} 25Z`} />)}
      {digits.map((d, i) => <path key={i} class="lvl-digit" fill="url(#lvl-pink)" fill-rule="evenodd" transform={`translate(${i * CELL + 10} 28)`} d={DIGITS[d]} />)}
      {seams.map((x) => <path key={x} class="lvl-frame" d={`M${x - 17} 78L${x} 66L${x + 17} 78L${x} 90Z`} />)}
      {/* el brillo del plástico: media luna clara en la mitad de abajo */}
      <ellipse class="lvl-gloss" cx={w * 0.72} cy="178" rx={w * 0.9 + 60} ry="108" clip-path="url(#lvl-clip)" />
    </svg>
  )
}
