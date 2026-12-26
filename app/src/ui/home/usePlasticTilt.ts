import type { RefObject } from 'preact'
import { useEffect } from 'preact/hooks'
import { clampTilt as clamp, watchTilt, type Tilt } from '../../lib/tilt'

/** Dónde está el puntero dentro de la funda, de -1 (izquierda/arriba) a 1 (derecha/abajo). */
export function tiltFromPoint(px: number, py: number, r: { left: number; top: number; width: number; height: number }): Tilt {
  return { x: clamp(((px - r.left) / r.width) * 2 - 1), y: clamp(((py - r.top) / r.height) * 2 - 1) }
}

/**
 * El pase se inclina en 3D y la luz se mueve por su cristal como en un objeto de verdad: con el ratón (PC), con el dedo mientras lo
 * apoyas y con el giroscopio al inclinar el móvil.
 * Escribe --tx y --ty (de -1 a 1) en .pass-sleeve; el resto es CSS. Si el sistema reduce el movimiento, no se mueve.
 */
export function usePlasticTilt(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const sleeves = new Map<HTMLElement, { now: Tilt; to: Tilt }>()
    el.querySelectorAll<HTMLElement>('.pass-sleeve').forEach((s) => sleeves.set(s, { now: { x: 0, y: 0 }, to: { x: 0, y: 0 } }))
    let frame = 0
    // cada fotograma se acerca a su objetivo (suavizado); se para solo cuando todo está quieto
    const tick = () => {
      let moving = false
      for (const [s, t] of sleeves) {
        const dx = (t.to.x - t.now.x) * 0.14
        const dy = (t.to.y - t.now.y) * 0.14
        if (Math.abs(dx) + Math.abs(dy) < 0.0003) continue
        t.now.x += dx
        t.now.y += dy
        moving = true
        s.style.setProperty('--tx', t.now.x.toFixed(3))
        s.style.setProperty('--ty', t.now.y.toFixed(3))
      }
      frame = moving ? requestAnimationFrame(tick) : 0
    }
    const aim = (s: HTMLElement | undefined, to: Tilt) => {
      const t = s && sleeves.get(s)
      if (!t) return
      t.to = to
      if (!frame) frame = requestAnimationFrame(tick)
    }
    const sleeveAt = (target: EventTarget | null) => (target as Element | null)?.closest?.<HTMLElement>('.pass-sleeve') ?? undefined

    let tilted = false
    const offTilt = watchTilt((t) => {
      tilted = true
      for (const s of sleeves.keys()) aim(s, t)
    })
    const move = (e: PointerEvent) => {
      const s = sleeveAt(e.target)
      if (!s || (e.pointerType !== 'mouse' && !e.pressure)) return
      aim(s, tiltFromPoint(e.clientX, e.clientY, s.getBoundingClientRect()))
    }
    const leave = (e: PointerEvent) => {
      const s = sleeveAt(e.target)
      if (s && !s.contains(e.relatedTarget as Node)) aim(s, { x: 0, y: 0 })
    }
    const lift = (e: PointerEvent) => e.pointerType !== 'mouse' && !tilted && aim(sleeveAt(e.target), { x: 0, y: 0 })
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerdown', move)
    el.addEventListener('pointerout', leave)
    el.addEventListener('pointerup', lift)
    el.addEventListener('pointercancel', lift)
    return () => {
      cancelAnimationFrame(frame)
      offTilt()
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerdown', move)
      el.removeEventListener('pointerout', leave)
      el.removeEventListener('pointerup', lift)
      el.removeEventListener('pointercancel', lift)
    }
  }, [])
}
