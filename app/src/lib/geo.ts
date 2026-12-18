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

const same = (a: LatLon, b: LatLon) => a[0] === b[0] && a[1] === b[1]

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
  const lengths = usable.map(traceLengthKm)

  // Tramos por extremo: así cada paso mira solo los que tocan la cadena, no todos (era cúbico).
  const at = new Map<string, number[]>()
  const key = (p: LatLon) => `${p[0]},${p[1]}`
  const addEnd = (p: LatLon, i: number) => {
    const k = key(p)
    const list = at.get(k)
    if (list) {
      if (!list.includes(i)) list.push(i)
    } else at.set(k, [i])
  }
  usable.forEach((w, i) => {
    addEnd(w[0], i)
    addEnd(w[w.length - 1], i)
  })

  function build(start: number): LatLon[] {
    const used = new Set<number>([start])
    const base = usable[start]
    const front: LatLon[] = [] // puntos añadidos antes del inicio, del más cercano al más lejano
    const back: LatLon[] = [] // puntos añadidos después del final
    const headOf = () => (front.length ? front[front.length - 1] : base[0])
    const tailOf = () => (back.length ? back[back.length - 1] : base[base.length - 1])

    while (!same(headOf(), tailOf())) {
      const head = headOf()
      const tail = tailOf()
      let bestIdx = -1
      let bestSide: 'tail' | 'tailRev' | 'head' | 'headRev' | undefined
      const candidates = new Set([...(at.get(key(tail)) ?? []), ...(at.get(key(head)) ?? [])])
      for (const j of candidates) {
        if (used.has(j)) continue
        const w = usable[j]
        let side: typeof bestSide
        if (same(w[0], tail)) side = 'tail'
        else if (same(w[w.length - 1], tail)) side = 'tailRev'
        else if (same(w[w.length - 1], head)) side = 'head'
        else if (same(w[0], head)) side = 'headRev'
        // el más largo gana; a igualdad, el de índice menor
        if (side && (bestIdx === -1 || lengths[j] > lengths[bestIdx] || (lengths[j] === lengths[bestIdx] && j < bestIdx))) {
          bestIdx = j
          bestSide = side
        }
      }
      if (bestIdx === -1 || !bestSide) break
      used.add(bestIdx)
      const w = usable[bestIdx]
      if (bestSide === 'tail') for (let k = 1; k < w.length; k++) back.push(w[k])
      else if (bestSide === 'tailRev') for (let k = w.length - 2; k >= 0; k--) back.push(w[k])
      else if (bestSide === 'head') for (let k = w.length - 2; k >= 0; k--) front.push(w[k])
      else for (let k = 1; k < w.length; k++) front.push(w[k])
    }
    return [...front.reverse(), ...base, ...back].map((p) => [p[0], p[1]] as LatLon)
  }

  // Solo se guardan la cadena más larga y la cerrada más larga: guardarlas todas llenaba la memoria.
  type Chain = { points: LatLon[]; km: number; closed: boolean }
  let longest: Chain | undefined
  let longestClosed: Chain | undefined
  for (let i = 0; i < usable.length; i++) {
    const points = build(i)
    const chain: Chain = {
      points,
      km: traceLengthKm(points),
      closed: points.length > 2 && same(points[0], points[points.length - 1]),
    }
    if (!longest || chain.km > longest.km) longest = chain
    if (chain.closed && (!longestClosed || chain.km > longestClosed.km)) longestClosed = chain
  }
  // Un circuito es un bucle: se prefiere el bucle cerrado más largo salvo que sea mucho más corto que la
  // cadena más larga (p. ej. una rotonda cerrada frente a un circuito mal mapeado que quedó abierto).
  const pick = longestClosed && longestClosed.km >= 0.6 * longest!.km ? longestClosed : longest!
  return { points: pick.points, closed: pick.closed }
}
