import type { RefObject } from 'preact'
import { useEffect } from 'preact/hooks'

export type Tilt = { x: number; y: number }

const clamp = (v: number) => Math.max(-1, Math.min(1, v))

/** Dónde está el puntero dentro de la funda, de -1 (izquierda/arriba) a 1 (derecha/abajo). */
export function tiltFromPoint(px: number, py: number, r: { left: number; top: number; width: number; height: number }): Tilt {
  return { x: clamp(((px - r.left) / r.width) * 2 - 1), y: clamp(((py - r.top) / r.height) * 2 - 1) }
}

/** Inclinación del móvil respecto a cómo lo sostienes (base): ±22° de giro llegan al tope. */
export function tiltFromOrientation(gamma: number, beta: number, base: { gamma: number; beta: number }): Tilt {
  return { x: clamp((gamma - base.gamma) / 22), y: clamp((beta - base.beta) / 22) }
}

type OrientationPermission = { requestPermission?: () => Promise<'granted' | 'denied'> }

/**
 * El pase se inclina en 3D y la luz se mueve por su cristal como en un objeto de verdad: con el ratón (PC), con el dedo mientras lo
 * apoyas y con el giroscopio al inclinar el móvil (iOS lo pide la primera vez que tocas el pase).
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

    // giroscopio: la base sigue despacio a cómo sostienes el móvil, así funciona tumbado o de pie
    let base: { gamma: number; beta: number } | undefined
    const orient = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return
      base = base ? { gamma: base.gamma + (e.gamma - base.gamma) * 0.02, beta: base.beta + (e.beta - base.beta) * 0.02 } : { gamma: e.gamma, beta: e.beta }
      const t = tiltFromOrientation(e.gamma, e.beta, base)
      for (const s of sleeves.keys()) aim(s, t)
    }
    let asked = false
    const listenOrientation = () => addEventListener('deviceorientation', orient)
    const Orientation = (window as unknown as { DeviceOrientationEvent?: OrientationPermission }).DeviceOrientationEvent
    if (Orientation && !Orientation.requestPermission && matchMedia('(pointer: coarse)').matches) listenOrientation() // Android: sin permiso

    const move = (e: PointerEvent) => {
      const s = sleeveAt(e.target)
      if (!s || (e.pointerType !== 'mouse' && !e.pressure)) return
      aim(s, tiltFromPoint(e.clientX, e.clientY, s.getBoundingClientRect()))
    }
    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' && !asked && Orientation?.requestPermission) {
        asked = true // iOS: solo se puede pedir tocando; si dice que no, queda el dedo
        Orientation.requestPermission().then((r) => r === 'granted' && listenOrientation(), () => {})
      }
      move(e)
    }
    const leave = (e: PointerEvent) => {
      const s = sleeveAt(e.target)
      if (s && !s.contains(e.relatedTarget as Node)) aim(s, { x: 0, y: 0 })
    }
    const lift = (e: PointerEvent) => e.pointerType !== 'mouse' && !base && aim(sleeveAt(e.target), { x: 0, y: 0 })
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointerout', leave)
    el.addEventListener('pointerup', lift)
    el.addEventListener('pointercancel', lift)
    return () => {
      cancelAnimationFrame(frame)
      removeEventListener('deviceorientation', orient)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointerout', leave)
      el.removeEventListener('pointerup', lift)
      el.removeEventListener('pointercancel', lift)
    }
  }, [])
}
