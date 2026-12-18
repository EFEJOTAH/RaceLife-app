import type { LatLon } from './geo'

const MAX_POINTS = 2000 // el máximo que admite un trazado guardado
const NUM = String.raw`-?\d{1,3}(?:\.\d+)?`
const ONE_PAIR = new RegExp(String.raw`^\s*(${NUM})\s*[,;\s]\s*(${NUM})\s*$`)
// 45°37'08.8"N 9°16'57.5"E (también con ′ ″ y con O por «oeste»)
const DMS = new RegExp(
  String.raw`(\d{1,3})\s*[°º]\s*(\d{1,2})\s*['′’]\s*(\d{1,2}(?:[.,]\d+)?)\s*(?:["″”]|'')?\s*([NSns])[\s,;]*` +
    String.raw`(\d{1,3})\s*[°º]\s*(\d{1,2})\s*['′’]\s*(\d{1,2}(?:[.,]\d+)?)\s*(?:["″”]|'')?\s*([EWOewo])`,
  'g',
)

const valid = (lat: number, lon: number) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180

function dms(d: string, m: string, s: string, hemisphere: string): number {
  const value = Number(d) + Number(m) / 60 + Number(s.replace(',', '.')) / 3600
  return /[SsWwOo]/.test(hemisphere) ? -value : value
}

/** Enlaces de Google Maps: el punto exacto del lugar (`!3d…!4d…`), el centro del mapa (`@lat,lon`) o `?q=`/`ll=`/`query=`. */
function fromGoogleUrl(text: string): LatLon | undefined {
  const exact = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(text)
  const center = /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(text)
  const query = /[?&](?:q|ll|query)=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(text)
  const m = exact ?? center ?? query
  if (!m) return undefined
  const lat = Number(m[1])
  const lon = Number(m[2])
  return valid(lat, lon) ? [lat, lon] : undefined
}

/** Una línea con un punto «lat, lon» o varios separados por «;». Devuelve [] si la línea no es solo coordenadas. */
function fromLine(line: string): LatLon[] {
  const bare = line.replace(/^[\s(\[]+|[\s)\]]+$/g, '')
  if (!bare) return []
  const parts = ONE_PAIR.test(bare) ? [bare] : bare.split(';')
  const points: LatLon[] = []
  for (const part of parts) {
    const m = ONE_PAIR.exec(part)
    if (!m) return [] // basta una parte que no sea coordenada para descartar la línea (texto suelto, «Curva 1»…)
    const lat = Number(m[1])
    const lon = Number(m[2])
    if (valid(lat, lon)) points.push([lat, lon])
  }
  return points
}

/**
 * Lee coordenadas pegadas desde Google Maps: «lat, lon» (clic derecho → copiar), un enlace, grados-minutos-segundos,
 * o una lista de ellas (una por línea o separadas por «;»). Lo que no sea coordenadas se salta; lo fuera de rango se descarta.
 */
export function parseCoordinates(text: string): LatLon[] {
  if (/https?:\/\//.test(text)) {
    const p = fromGoogleUrl(text)
    if (p) return [p]
  }

  const found: LatLon[] = []
  for (const m of text.matchAll(DMS)) {
    const lat = dms(m[1], m[2], m[3], m[4])
    const lon = dms(m[5], m[6], m[7], m[8])
    if (valid(lat, lon)) found.push([lat, lon])
  }
  if (found.length === 0) for (const line of text.split(/\r?\n/)) found.push(...fromLine(line))

  const out: LatLon[] = []
  for (const p of found) {
    const last = out[out.length - 1]
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p)
    if (out.length >= MAX_POINTS) break
  }
  return out
}
