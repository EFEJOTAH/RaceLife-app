// Los números en directo: el juego manda datos tres veces por segundo y, entre uno y otro, el número recorre los valores de en medio en vez de saltar.
// Va por fuera de Preact (escribe el texto a mano) para no repintar la pantalla entera a cada paso: al lado está corriendo el juego.
import { useLayoutEffect, useRef } from 'preact/hooks'
import { telemetryAvailable } from '../../telemetry/bridge'

export interface Glide { from: number; to: number; at: number; span: number }
export const valueAt = (g: Glide, now: number): number => (now >= g.at + g.span ? g.to : g.from + (g.to - g.from) * Math.max(0, (now - g.at) / g.span))
export const aim = (g: Glide | undefined, to: number, now: number, span: number): Glide => (g?.to === to ? g : { from: g ? valueAt(g, now) : to, to, at: now, span })

const STEP_MS = 40 // 25 veces por segundo: más no se nota en una cifra y sí en el juego
const SPAN_MS = telemetryAvailable() ? 330 : 700 // lo que tarda en llegar el dato siguiente: del juego, o del PC por la wifi
const still = typeof matchMedia === 'undefined' ? undefined : matchMedia('(prefers-reduced-motion: reduce)')

interface Item { el: HTMLElement; g: Glide; f: (n: number) => string }
const moving = new Set<Item>()
let frame = 0, painted = 0
const write = (i: Item, now: number) => { const t = i.f(valueAt(i.g, now)); if (i.el.textContent !== t) i.el.textContent = t }
function step(now: number): void {
  if (now - painted >= STEP_MS) {
    painted = now
    for (const i of moving) { write(i, now); if (now >= i.g.at + i.g.span) moving.delete(i) }
  }
  frame = moving.size ? requestAnimationFrame(step) : 0
}

/** Un número que se mueve seguido. `f` lo escribe. */
export function Roll({ v, f }: { v: number; f: (n: number) => string }) {
  const el = useRef<HTMLDataElement>(null), item = useRef<Item | undefined>(undefined)
  useLayoutEffect(() => {
    const now = performance.now(), g = aim(item.current?.g, v, now, still?.matches ? 0 : SPAN_MS)
    const i = (item.current = Object.assign(item.current ?? { el: el.current! }, { g, f }) as Item)
    write(i, now)
    if (now < g.at + g.span && g.from !== g.to) { moving.add(i); frame ||= requestAnimationFrame(step) }
  })
  useLayoutEffect(() => () => { moving.delete(item.current!) }, [])
  return <data ref={el} value={v} />
}
