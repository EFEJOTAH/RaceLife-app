// La pegatina para enseñar: pegada en una hoja del álbum, con el circuito, el coche y la fecha. Se dibuja aquí mismo; no sale nada del PC.
import type { Spot } from '../../domain/stickers'
import { fmtLapTime } from '../../domain/lapTime'
import { inked } from './Sticker'
import { shine } from './holo'
import { artOf } from './stickerSet'

const W = 1080, H = 1350, INK = '#17150f'

/** El tamaño más grande, hasta `max`, con el que el texto cabe en `width`. */
export function fitSize(max: number, width: number, measure: (size: number) => number): number {
  const w = measure(max)
  return w <= width ? max : Math.floor((max * width) / w)
}

const load = async (src: string) => { const i = new Image(); i.src = src; await i.decode(); return i }

export async function stickerPhoto(id: string, spot: Spot): Promise<Blob> {
  const won = spot.won!, art = artOf(id, spot.track)
  const [ink, paper] = await Promise.all([inked(art), load('/art/welcome/paper.webp'), document.fonts.load("60px 'Saira Stencil One'"), document.fonts.load("50px 'Permanent Marker'"), document.fonts.load("600 34px 'Barlow SC'")])
  const c = document.createElement('canvas'), x = c.getContext('2d')!
  c.width = W; c.height = H
  x.fillStyle = '#e9e1cd'; x.fillRect(0, 0, W, H)
  x.globalCompositeOperation = 'multiply'
  const k = Math.max(W / paper.width, H / paper.height)
  x.drawImage(paper, (W - paper.width * k) / 2, (H - paper.height * k) / 2, paper.width * k, paper.height * k)
  x.globalCompositeOperation = 'source-over'

  const foil = document.createElement('canvas'), n = 900
  foil.width = foil.height = n
  // con la luz de lado es como mejor se le ven los colores
  if (!shine(foil, ink, art, [0.25, -0.2])) foil.getContext('2d')!.drawImage(ink, 0, 0, n, n)
  x.save()
  x.translate(W / 2, 530); x.rotate(-0.028)
  x.shadowColor = 'rgba(40, 25, 5, 0.5)'; x.shadowBlur = 26; x.shadowOffsetY = 14
  x.drawImage(foil, -n / 2, -n / 2)
  x.restore()

  x.textAlign = 'center'; x.fillStyle = INK
  const write = (text: string, y: number, max: number, font: (size: number) => string, color = INK) => {
    x.font = font(fitSize(max, W - 140, (s) => { x.font = font(s); return x.measureText(text).width })); x.fillStyle = color
    x.fillText(text, W / 2, y)
  }
  write(new Date(won.at).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }), 1060, 50, (s) => `${s}px 'Permanent Marker'`, '#26335c')
  write(spot.track.toUpperCase(), 1140, 66, (s) => `${s}px 'Saira Stencil One'`)
  write([won.car, won.lap > 0 && `mejor vuelta ${fmtLapTime(won.lap)}`].filter(Boolean).join(', '), 1196, 36, (s) => `600 ${s}px 'Barlow SC'`)
  write('RACELIFE', 1274, 34, (s) => `${s}px 'Saira Stencil One'`)
  // la licencia de la foto pide nombrar a su autor allá donde se enseñe
  write(`Grabado a partir de una foto de ${art.photo.by} (${art.photo.lic})`, 1318, 22, (s) => `600 ${s}px 'Barlow SC'`, '#6b5f45')
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('No se pudo crear la imagen.'))), 'image/png'))
}
