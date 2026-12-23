// Lo que el Crono GPS dibuja en un lienzo: los datos encima del vídeo y la tarjeta para compartir.
import { fmtLapTime } from '../../domain/lapTime'
import type { LapTrace } from '../../domain/types'
import { fmtDate, fmtSec } from '../../lib/format'

export const fmtDelta = (ms: number) => `${ms > 0 ? '+' : ms < 0 ? '−' : ''}${fmtSec(ms)}`

/** Encaja un recorrido en un cuadrado de 0 a 1, con el norte arriba y sin deformarlo. */
export function fitPath(x: number[], z: number[]) {
  const minX = Math.min(...x)
  const maxX = Math.max(...x)
  const minZ = Math.min(...z)
  const maxZ = Math.max(...z)
  const size = Math.max(maxX - minX, maxZ - minZ) || 1
  const to = (px: number, pz: number): [number, number] => [(px - (minX + maxX) / 2) / size + 0.5, 0.5 - (pz - (minZ + maxZ) / 2) / size]
  return { to, path: x.map((v, i) => to(v, z[i])) }
}

/** Un recorrido encajado (de 0 a 1) como trazo SVG de un cuadro de 100. */
export const svgLine = (path: [number, number][]) => path.map(([x, y], i) => `${i ? 'L' : 'M'}${(x * 100).toFixed(2)} ${(y * 100).toFixed(2)}`).join(' ')

/** Lo que se pinta encima del vídeo. */
export interface Hud {
  kmh: number
  lapMs: number
  lapNo: number
  deltaMs?: number
  gLat: number
  gLon: number
  path?: [number, number][]
  dot?: [number, number]
}

const FONT = "'DIN Condensed', Bahnschrift, 'Avenir Next Condensed', 'Arial Narrow', sans-serif"

function drawPath(ctx: CanvasRenderingContext2D, path: [number, number][], x: number, y: number, size: number, width: number) {
  ctx.beginPath()
  path.forEach(([px, py], i) => (i ? ctx.lineTo(x + px * size, y + py * size) : ctx.moveTo(x + px * size, y + py * size)))
  ctx.lineWidth = width
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#fff'
  ctx.stroke()
}

function dotAt(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, 7)
  ctx.fillStyle = color
  ctx.fill()
}

/** Tiempo, diferencia, velocidad, fuerzas G y mapa, a escala del vídeo. */
export function drawHud(ctx: CanvasRenderingContext2D, w: number, h: number, d: Hud) {
  const u = Math.min(w, h) / 100
  const dark = 'rgba(10,11,13,0.72)'
  const box = (x: number, y: number, bw: number, bh: number, color = dark) => {
    ctx.fillStyle = color
    ctx.fillRect(x, y, bw, bh)
  }
  const text = (t: string, x: number, y: number, size: number, color = '#fff', align: CanvasTextAlign = 'left') => {
    ctx.font = `700 ${size * u}px ${FONT}`
    ctx.fillStyle = color
    ctx.textAlign = align
    ctx.fillText(t, x, y)
  }
  box(3 * u, 3 * u, 46 * u, 18 * u)
  text(`VUELTA ${d.lapNo}`, 5 * u, 8 * u, 4, '#c6f22e')
  text(fmtLapTime(Math.round(d.lapMs)), 5 * u, 18 * u, 11)
  if (d.deltaMs !== undefined) {
    box(3 * u, 22 * u, 24 * u, 8 * u, d.deltaMs > 0 ? '#d1102f' : '#1f9d4a')
    text(fmtDelta(d.deltaMs), 15 * u, 28 * u, 6, '#fff', 'center')
  }
  box(3 * u, h - 21 * u, 32 * u, 18 * u)
  text(String(Math.round(d.kmh)), 25 * u, h - 7 * u, 14, '#fff', 'right')
  text('km/h', 26 * u, h - 7 * u, 4, '#c6f22e')
  // fuerzas G: el punto se va hacia donde te empuja el coche
  const cx = w - 14 * u
  const cy = h - 14 * u
  const clamp = (v: number) => Math.max(-1.4, Math.min(1.4, v))
  dotAt(ctx, cx, cy, 10 * u, dark)
  dotAt(ctx, cx + (clamp(d.gLat) / 1.4) * 9 * u, cy + (clamp(d.gLon) / 1.4) * 9 * u, 1.6 * u, '#ff2d78')
  if (d.path?.length) {
    const size = 24 * u
    box(w - size - 5 * u, 3 * u, size + 2 * u, size + 2 * u)
    drawPath(ctx, d.path, w - size - 4 * u, 4 * u, size, 0.7 * u)
    if (d.dot) dotAt(ctx, w - size - 4 * u + d.dot[0] * size, 4 * u + d.dot[1] * size, 1.3 * u, '#c6f22e')
  }
}

/** Tarjeta con tu mejor vuelta de la sesión, para guardarla o compartirla. */
export async function shareCard(info: { circuit: string; car: string; date: string; lap: LapTrace; laps: number; maxKmh?: number; sectors: number[] }): Promise<Blob> {
  const c = document.createElement('canvas')
  c.width = 1080
  c.height = 1350
  const ctx = c.getContext('2d')!
  const bg = ctx.createRadialGradient(270, 160, 0, 270, 160, 1300)
  bg.addColorStop(0, '#1796b5')
  bg.addColorStop(1, '#06415a')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, c.width, c.height)
  const text = (t: string, x: number, y: number, size: number, color: string) => {
    ctx.font = `700 ${size}px Impact, ${FONT}`
    ctx.fillStyle = color
    ctx.textAlign = 'center'
    ctx.fillText(t, x, y, 960)
  }
  ctx.fillStyle = '#f6c915'
  ctx.fillRect(40, 60, 1000, 150)
  text(info.circuit.toUpperCase(), 540, 172, 104, '#101113')
  text(`${info.car.toUpperCase()} · ${fmtDate(info.date)}`, 540, 280, 48, '#fff')
  drawPath(ctx, fitPath(info.lap.profile.x, info.lap.profile.z).path, 240, 330, 600, 16)
  ctx.fillStyle = '#101113'
  ctx.fillRect(40, 970, 1000, 230)
  text('MEJOR VUELTA', 540, 1030, 42, '#c6f22e')
  text(fmtLapTime(info.lap.ms), 540, 1170, 150, '#fff')
  const extra = [`${info.laps} ${info.laps === 1 ? 'VUELTA' : 'VUELTAS'}`, info.maxKmh ? `${Math.round(info.maxKmh)} KM/H` : '', info.sectors.map((s, i) => `S${i + 1} ${(s / 1000).toFixed(2)}`).join('  ')].filter(Boolean)
  text(extra.join(' · '), 540, 1262, 40, '#fff')
  text('RACELIFE', 540, 1322, 34, '#f6c915')
  return new Promise((done, fail) => c.toBlob((b) => (b ? done(b) : fail(new Error('No se pudo crear la imagen.'))), 'image/png'))
}
