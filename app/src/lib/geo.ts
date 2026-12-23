/** [latitud, longitud] en grados. */
export type LatLon = [number, number]

const EARTH_KM = 6371.0088
const rad = (deg: number) => (deg * Math.PI) / 180

export function haversineKm(a: LatLon, b: LatLon): number {
  const dLat = rad(b[0] - a[0])
  const dLon = rad(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function traceLengthKm(points: LatLon[]): number {
  let km = 0
  for (let i = 1; i < points.length; i++) km += haversineKm(points[i - 1], points[i])
  return km
}

// Distancia de un punto a un segmento en un plano local (metros): suficiente para simplificar un circuito.
function localMeters(points: LatLon[]): Array<[number, number]> {
  const k = Math.cos(rad(points.reduce((s, p) => s + p[0], 0) / points.length))
  return points.map(([lat, lon]) => [lon * k * 111_320, lat * 110_540])
}

function segmentDistance(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  if (len2 === 0) return Math.hypot(p[0] - a[0], p[1] - a[1])
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2))
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))
}

/** Douglas–Peucker iterativo: índices que se conservan con una tolerancia dada (metros). */
function keepIndices(xy: Array<[number, number]>, tolerance: number): number[] {
  const keep = new Set<number>([0, xy.length - 1])
  const stack: Array<[number, number]> = [[0, xy.length - 1]]
  while (stack.length) {
    const [from, to] = stack.pop()!
    let worst = -1
    let worstDist = tolerance
    for (let i = from + 1; i < to; i++) {
      const d = segmentDistance(xy[i], xy[from], xy[to])
      if (d > worstDist) {
        worst = i
        worstDist = d
      }
    }
    if (worst !== -1) {
      keep.add(worst)
      stack.push([from, worst], [worst, to])
    }
  }
  return [...keep].sort((a, b) => a - b)
}

/**
 * Reduce el trazado a `maxPoints` puntos o menos con Douglas–Peucker, buscando la tolerancia más pequeña
 * que lo consigue. Conserva siempre el primer y el último punto, y solo devuelve puntos de la entrada.
 */
export function simplifyTrace(points: LatLon[], maxPoints: number): LatLon[] {
  const limit = Math.max(2, Math.floor(maxPoints))
  if (points.length <= limit) return points.map((p) => [p[0], p[1]] as LatLon)

  const xy = localMeters(points)
  let lo = 0
  let hi = traceLengthKm(points) * 1000 // con esta tolerancia solo sobreviven los extremos
  let best = keepIndices(xy, hi)
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    const idx = keepIndices(xy, mid)
    if (idx.length <= limit) {
      best = idx
      hi = mid
    } else {
      lo = mid
    }
  }
  return best.map((i) => [points[i][0], points[i][1]] as LatLon)
}

/**
 * Une tramos que comparten un extremo exacto (OpenStreetMap repite el mismo nodo en los tramos vecinos).
 * Prueba cada tramo como inicio y se queda con la cadena más larga: empieza extendiendo por un extremo o por
 * el otro con el tramo no usado más largo que enlace (invirtiéndolo si hace falta), y para al cerrarse el
 * bucle o al no haber continuación. Nunca añade puntos que no estén en la entrada ni rellena huecos.
 */
// shortcut: unión voraz, sin explorar ramificaciones; mejorar si un circuito real sale cortado.
export function chainWays(ways: LatLon[][]): { points: LatLon[]; closed: boolean } {
  const usable = ways.filter((w) => w.length >= 2)
  if (usable.length === 0) return { points: [], closed: false }
  const km = usable.map(traceLengthKm)

  // Cada extremo es un número, y de cada uno se sabe qué tramos lo tocan. Las cadenas se montan solo con tramos:
  // los puntos (miles por cadena) se copian al final y una única vez, para la elegida.
  const ids = new Map<string, number>()
  const touching: number[][] = []
  const node = (p: LatLon, way: number): number => {
    const k = `${p[0]},${p[1]}`
    let id = ids.get(k)
    if (id === undefined) {
      id = touching.length
      ids.set(k, id)
      touching.push([])
    }
    if (touching[id].at(-1) !== way) touching[id].push(way)
    return id
  }
  const from = usable.map((w, i) => node(w[0], i))
  const to = usable.map((w, i) => node(w[w.length - 1], i))

  type Link = { way: number; reversed: boolean }
  type Chain = { links: Link[]; km: number; closed: boolean }

  function build(start: number): Chain {
    const used = new Set([start])
    const front: Link[] = [] // lo añadido antes del inicio, del más cercano al más lejano
    const back: Link[] = []
    let head = from[start]
    let tail = to[start]
    while (head !== tail) {
      let best = -1
      for (const end of [tail, head])
        for (const w of touching[end]) {
          // el más largo gana; a igualdad, el de índice menor
          if (!used.has(w) && (best === -1 || km[w] > km[best] || (km[w] === km[best] && w < best))) best = w
        }
      if (best === -1) break
      used.add(best)
      if (from[best] === tail || to[best] === tail) {
        const reversed = from[best] !== tail
        back.push({ way: best, reversed })
        tail = reversed ? from[best] : to[best]
      } else {
        const reversed = to[best] !== head
        front.push({ way: best, reversed })
        head = reversed ? to[best] : from[best]
      }
    }
    const links = [...front.reverse(), { way: start, reversed: false }, ...back]
    return { links, km: links.reduce((sum, l) => sum + km[l.way], 0), closed: head === tail && (links.length > 1 || usable[start].length > 2) }
  }

  let longest: Chain | undefined
  let longestClosed: Chain | undefined
  for (let i = 0; i < usable.length; i++) {
    const chain = build(i)
    if (!longest || chain.km > longest.km) longest = chain
    if (chain.closed && (!longestClosed || chain.km > longestClosed.km)) longestClosed = chain
  }
  // Un circuito es un bucle: se prefiere el bucle cerrado más largo salvo que sea mucho más corto que la
  // cadena más larga (p. ej. una rotonda cerrada frente a un circuito mal mapeado que quedó abierto).
  const pick = longestClosed && longestClosed.km >= 0.6 * longest!.km ? longestClosed : longest!
  const points: LatLon[] = []
  for (const { way, reversed } of pick.links) {
    const w = reversed ? usable[way].toReversed() : usable[way]
    for (const p of points.length ? w.slice(1) : w) points.push([p[0], p[1]])
  }
  return { points, closed: pick.closed }
}
