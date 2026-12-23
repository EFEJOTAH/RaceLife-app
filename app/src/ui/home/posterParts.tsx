// Los rótulos del pase colgado, que siempre caben.

export const up = (text: string) => text.toLocaleUpperCase('es')

/** Reparte el nombre en hasta tres líneas de largo parecido, para el rótulo. */
export function nameLines(name: string): string[] {
  const words = up(name).split(/(?<=[\s-])/).filter(Boolean)
  const max = Math.max(name.length > 28 ? 3 : name.length > 11 ? 2 : 1, 1)
  const target = name.length / max
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    if (line && lines.length < max - 1 && line.length + w.length / 2 > target) {
      lines.push(line.trim())
      line = ''
    }
    line += w
  }
  lines.push(line.trim())
  return lines
}

/** El cuerpo de letra más grande que cabe en ese ancho. `em`: lo que ocupa de media una letra (0,69 la de plantilla en mayúsculas). */
export const size = (text: string, max: number, width: number, em = 0.69) => Math.min(max, width / (Math.max(text.length, 1) * em))

/** El circuito como lo llama todo el mundo: «Autodromo Nazionale Monza» es Monza. */
export const shortCircuit = (name: string) => name.replace(/^(?:(?:aut[oó]dromo|circuito?|nazionale|internazionale|internacional|international|de|del|di|da)\s+)+/i, '') || name

/** El nombre, a plantilla blanca sobre el brochazo negro del cartel. */
export function StickerName({ lines, cx, cy, width, maxSize }: { lines: string[]; cx: number; cy: number; width: number; maxSize: number }) {
  const body = Math.min([maxSize, maxSize * 0.56, maxSize * 0.345][lines.length - 1], ...lines.map((l) => size(l, maxSize, width)))
  const row = body * 0.98
  return (
    <g transform={`rotate(-2.8 ${cx} ${cy})`} class="logo" font-size={body} text-anchor="middle" fill="#fff">
      {lines.map((text, i) => <text key={i} class="logo" stroke="#0a0c0e" stroke-width={body * 0.09} paint-order="stroke" stroke-linejoin="round" x={cx} y={cy + (i - (lines.length - 1) / 2) * row + body * 0.36}>{text}</text>)}
    </g>
  )
}
