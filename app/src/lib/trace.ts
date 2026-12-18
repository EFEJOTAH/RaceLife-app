/**
 * Proyecta un trazado [latitud, longitud] a un lienzo SVG de `width` × `height`.
 * Proyección equirrectangular con la longitud corregida por el coseno de la latitud media;
 * una sola escala para los dos ejes (no deforma) y el trazado queda centrado con margen `pad`.
 * Devuelve el `d` de un path SVG y el primer punto (la meta); undefined si no hay nada que dibujar.
 */
export function projectTrace(
  points: Array<[number, number]>,
  width: number,
  height: number,
  pad = 12,
): { d: string; start: [number, number] } | undefined {
  if (points.length < 2) return undefined

  const meanLat = points.reduce((sum, [lat]) => sum + lat, 0) / points.length
  const k = Math.cos((meanLat * Math.PI) / 180)
  const raw = points.map(([lat, lon]): [number, number] => [lon * k, -lat]) // el norte queda arriba

  const xs = raw.map((p) => p[0])
  const ys = raw.map((p) => p[1])
  const [minX, minY] = [Math.min(...xs), Math.min(...ys)]
  const w = Math.max(...xs) - minX
  const h = Math.max(...ys) - minY
  if (w === 0 && h === 0) return undefined

  const scale = Math.min((width - 2 * pad) / w, (height - 2 * pad) / h) // si un eje mide 0, manda el otro
  const offX = pad + (width - 2 * pad - w * scale) / 2
  const offY = pad + (height - 2 * pad - h * scale) / 2
  const proj = raw.map(([x, y]): [number, number] => [offX + (x - minX) * scale, offY + (y - minY) * scale])

  const f = (n: number) => n.toFixed(1)
  const d = proj.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${f(x)} ${f(y)}`).join(' ')
  return { d, start: [Number(f(proj[0][0])), Number(f(proj[0][1]))] }
}
