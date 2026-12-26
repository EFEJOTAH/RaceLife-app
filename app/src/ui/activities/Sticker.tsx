// Una pegatina holográfica: el dibujo va horneado y la luz se calcula en directo. Una sola luz alumbra todas las que hay a la
// vista: sigue al ratón, al dedo o al giroscopio y, si nadie la mueve, se pasea despacio.
import { useEffect, useRef } from 'preact/hooks'
import { clampTilt as clamp, watchTilt } from '../../lib/tilt'
import { shine } from './holo'
import { artOf, type Art } from './stickerSet'

type Paint = (x: number, y: number) => void
const lit = new Set<{ paint: Paint; big: boolean }>()
const now = { x: 0.25, y: -0.2 }, to = { x: 0.25, y: -0.2 }
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches
let frame = 0, last = 0, touched = -1e9, off: (() => void) | undefined

function tick(t: number) {
  frame = requestAnimationFrame(tick)
  if (t - last < 30) return
  last = t
  if (t - touched > 2500) {
    // sin foco no se pasea: RaceLife suele quedarse detrás de un juego que necesita la gráfica
    if (!document.hasFocus()) return
    to.x = Math.sin(t / 1700) * 0.6; to.y = Math.cos(t / 2300) * 0.45
  }
  const k = t - touched > 2500 ? 0.05 : 0.18
  now.x += (to.x - now.x) * k; now.y += (to.y - now.y) * k
  // con una en la mano, las del libro esperan quietas
  const held = [...lit].some((s) => s.big)
  for (const s of lit) if (s.big || !held) s.paint(now.x, now.y)
}
function aim(x: number, y: number) { to.x = clamp(x); to.y = clamp(y); touched = performance.now() }

function light(paint: Paint, big: boolean) {
  const me = { paint, big }
  paint(now.x, now.y)
  if (still()) return () => {}
  if (!lit.size) {
    const move = (e: PointerEvent) => aim((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1), tilt = watchTilt((t) => aim(t.x, t.y))
    addEventListener('pointermove', move)
    frame = requestAnimationFrame(tick)
    off = () => { removeEventListener('pointermove', move); tilt(); cancelAnimationFrame(frame) }
  }
  lit.add(me)
  return () => { lit.delete(me); if (!lit.size) off?.() }
}

const images = new Map<string, Promise<HTMLImageElement>>()
function image(file: string): Promise<HTMLImageElement> {
  let p = images.get(file)
  if (!p) {
    const img = new Image()
    img.src = `/art/stickers/${file}.webp`
    p = img.decode().then(() => img)
    p.catch(() => images.delete(file))
    images.set(file, p)
  }
  return p
}

/** Los circuitos sin dibujo propio llevan su nombre en la placa negra. */
async function titled(img: HTMLImageElement, { name, blank }: Art): Promise<HTMLImageElement | HTMLCanvasElement> {
  if (!blank) return img
  await document.fonts.load("40px 'Saira Stencil One'")
  const c = document.createElement('canvas'), x = c.getContext('2d')!, n = (c.width = c.height = img.width), text = name.toUpperCase()
  let size = n * 0.17
  x.drawImage(img, 0, 0)
  do x.font = `${(size -= 1)}px 'Saira Stencil One'`; while (size > 12 && x.measureText(text).width > n * 0.64)
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'
  // blanco es lámina a la vista
  x.fillStyle = '#fff'; x.fillText(text, n / 2, n * 0.735)
  return c
}

/** El dibujo de una pegatina, ya con su nombre puesto. */
export const inked = (art: Art) => image(art.file).then((i) => titled(i, art))

/** `big`: la que tienes en la mano; además de brillar, se inclina. */
export function Sticker({ id, track, big = false }: { id: string; track: string; big?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null), art = artOf(id, track)
  useEffect(() => {
    const c = ref.current!
    let dark: (() => void) | undefined, gone = false
    // a los píxeles justos en que se ve: si la encoge el navegador, las líneas del grabado se rompen
    c.width = c.height = Math.min(900, Math.max(160, Math.round(c.clientWidth * Math.min(2, devicePixelRatio))))
    inked(art).then((ink) => {
      if (gone) return
      // cada una mira a la luz desde su sitio, así que no brillan todas igual
      const seat = big ? 0 : ([...id].reduce((h, k) => h + k.charCodeAt(0), 0) % 7) / 14 - 0.21
      dark = light((x, y) => {
        if (!shine(c, ink, art, [x + seat, y - seat])) c.getContext('2d')!.drawImage(ink, 0, 0, c.width, c.height)
        if (big && !still()) c.style.transform = `rotateX(${(-y * 14).toFixed(2)}deg) rotateY(${(x * 17).toFixed(2)}deg)`
      }, big)
    }, () => {})
    return () => { gone = true; dark?.() }
  }, [id, track])
  return <canvas ref={ref} class="stk" role="img" aria-label={`Pegatina holográfica de ${art.name}`} />
}
