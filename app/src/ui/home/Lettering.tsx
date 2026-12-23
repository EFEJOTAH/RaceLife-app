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

/** El sello holográfico con tu nivel: el papel irisado es CSS (.pass-seal) y aquí va lo impreso encima. */
export function LevelSeal({ level }: { level: number }) {
  const digits = [...String(level)].map(Number)
  const w = digits.length * 58 - 8, k = Math.min(0.74, 78 / w)
  return (
    <div class="pass-seal">
      <svg viewBox="0 0 160 160" role="img" aria-label={`Nivel ${level}`}>
        <defs><path id="seal-round" d="M80 80m-60 0a60 60 0 1 1 120 0a60 60 0 1 1-120 0" /></defs>
        <circle cx="80" cy="80" r="75" fill="none" stroke="#122130" stroke-width="2.5" />
        <circle cx="80" cy="80" r="51" fill="#0d1822" />
        <text font-size="17.5" class="logo" fill="#0d1822"><textPath href="#seal-round" textLength="368" lengthAdjust="spacing">NIVEL DE PILOTO ★ NIVEL DE PILOTO ★</textPath></text>
        <g transform={`translate(${80 - (w * k) / 2} ${80 - 55 * k}) scale(${k})`}>
          {digits.map((d, i) => <path key={i} class="seal-digit" fill-rule="evenodd" transform={`translate(${i * 58} 0)`} d={DIGITS[d]} />)}
        </g>
      </svg>
    </div>
  )
}
