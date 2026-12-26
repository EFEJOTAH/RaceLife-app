// Código QR pequeño para que el iPhone abra una dirección con la cámara.
// shortcut: solo la versión 2 con corrección L (hasta 32 letras sin acentos), ampliar si algún día hay que enseñar algo más largo que http://IP:puerto.

const SIZE = 25, DATA = 34, CHECK = 10

const times = (a: number, b: number) => {
  let r = 0
  for (let i = 7; i >= 0; i--) r = ((r << 1) ^ ((r >> 7) * 0x11d)) ^ (((b >> i) & 1) * a)
  return r
}
/** Los `n` códigos de corrección (Reed-Solomon) de esos datos. */
export function correction(data: number[], n: number): number[] {
  const gen = Array<number>(n).fill(0)
  gen[n - 1] = 1
  for (let i = 0, root = 1; i < n; i++, root = times(root, 2)) for (let j = 0; j < n; j++) gen[j] = times(gen[j], root) ^ (gen[j + 1] ?? 0)
  const rest = Array<number>(n).fill(0)
  for (const b of data) {
    const k = b ^ rest.shift()!
    rest.push(0)
    gen.forEach((g, i) => { rest[i] ^= times(g, k) })
  }
  return rest
}

/** Las casillas del código por filas, true = negra; undefined si el texto no cabe. */
export function qr(text: string): boolean[][] | undefined {
  const bytes = [...new TextEncoder().encode(text)]
  if (bytes.length > DATA - 2) return undefined
  const bits = [0b0100, bytes.length >> 4, bytes.length & 15, ...bytes.flatMap((b) => [b >> 4, b & 15]), 0] // de cuatro en cuatro: modo, largo, texto y fin
  const data = Array.from({ length: bits.length / 2 }, (_, i) => (bits[i * 2] << 4) | bits[i * 2 + 1])
  for (let pad = 0xec; data.length < DATA; pad ^= 0xec ^ 0x11) data.push(pad)
  const words = [...data, ...correction(data, CHECK)]

  const cells: (boolean | undefined)[][] = Array.from({ length: SIZE }, () => Array(SIZE).fill(undefined))
  const put = (x: number, y: number, on: boolean) => { if (x >= 0 && x < SIZE && y >= 0 && y < SIZE) cells[y][x] = on }
  const rings = (cx: number, cy: number, r: number, white: number[]) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) put(cx + dx, cy + dy, !white.includes(Math.max(Math.abs(dx), Math.abs(dy)))) }
  for (let i = 0; i < SIZE; i++) { put(i, 6, i % 2 === 0); put(6, i, i % 2 === 0) }
  rings(3, 3, 4, [2, 4]); rings(SIZE - 4, 3, 4, [2, 4]); rings(3, SIZE - 4, 4, [2, 4]); rings(18, 18, 2, [1])
  // corrección L y máscara 0, dos veces
  const format = 0b111011111000100, bit = (i: number) => ((format >> i) & 1) === 1
  for (let i = 0; i < 15; i++) {
    if (i < 6) put(8, i, bit(i)); else if (i < 8) put(8, i + 1, bit(i)); else if (i === 8) put(7, 8, bit(i)); else put(14 - i, 8, bit(i))
    if (i < 8) put(SIZE - 1 - i, 8, bit(i)); else put(8, SIZE - 15 + i, bit(i))
  }
  put(8, SIZE - 8, true)
  // los datos, en zigzag de abajo arriba desde la esquina derecha
  let n = 0
  for (let right = SIZE - 1; right > 0; right -= 2) {
    if (right === 6) right = 5
    for (let k = 0; k < SIZE; k++) for (const x of [right, right - 1]) {
      const y = (right + 1) & 2 ? k : SIZE - 1 - k
      if (cells[y][x] !== undefined) continue
      cells[y][x] = (((words[n >> 3] ?? 0) >> (7 - (n & 7))) & 1) === 1 !== ((x + y) % 2 === 0)
      n++
    }
  }
  return cells as boolean[][]
}
