import type { RefObject } from 'preact'
import { useEffect } from 'preact/hooks'
import type { HardwareScene } from './clipHardware'
import { lanyardLayout } from './lanyardLayout'
import { paintGloss } from './plasticGloss'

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
 * Las fundas de plástico de los pases se inclinan en 3D y la luz se mueve por ellas como en un objeto de verdad:
 * con el ratón (PC), con el dedo mientras lo apoyas y con el giroscopio al inclinar el móvil (iOS lo pide la primera vez que tocas un pase).
 * Escribe --tx y --ty (de -1 a 1) en cada .pass-sleeve para el CSS y pinta el brillo 3D del plástico (plasticGloss) en su canvas.
 * Si el sistema reduce el movimiento, el brillo se pinta igual pero la funda no se mueve.
 */
/**
 * Coloca el cordón como en DiRT 2 a partir de las proporciones de lanyardLayout (escaladas al ancho de la ranura): la ranura y la costura
 * de la funda, el lienzo del herraje 3D y los dos lados de la cinta, que bajan en V hasta la costura del ojo del giratorio.
 * Devuelve la altura de la costura dentro de la funda y lo que necesita el render 3D.
 */
function placeLanyard(sleeve: HTMLElement): { seam: number; scene?: HardwareScene; canvas?: HTMLCanvasElement } {
  const pass = sleeve.parentElement
  const clip = pass?.querySelector<HTMLElement>(':scope > .pass-clip')
  const straps = pass ? [...pass.querySelectorAll<HTMLElement>(':scope > .pass-strap')] : []
  const ws = Math.min(110, sleeve.offsetWidth * 0.26) // el ancho del agujero (CSS: 26%, máx. 110px)
  const lay = lanyardLayout(ws, straps[0]?.offsetWidth || 40)
  // el pase deja sitio arriba para el mosquetón, el giratorio y la costura, pero solo si sobra alto en la ventana:
  // si la tarjeta ya llena la pantalla, manda la tarjeta y el enganche se corta por arriba
  if (pass) {
    pass.style.paddingTop = ''
    const extra = Math.min(-lay.top + 14 - sleeve.offsetTop, innerHeight - pass.offsetHeight - 24)
    if (extra > 0) pass.style.paddingTop = `${parseFloat(getComputedStyle(pass).paddingTop) + extra}px`
  }
  sleeve.style.setProperty('--slot', `${lay.slotY}px`)
  sleeve.style.setProperty('--seam', `${lay.slotY + 15}px`)
  const canvas = clip?.querySelector<HTMLCanvasElement>('.clip-3d') ?? undefined
  if (!clip || !canvas) return { seam: lay.slotY + 15 }
  const cx = sleeve.offsetLeft + sleeve.offsetWidth / 2 // centro de la ranura en el pase
  const pad = Math.max(8, ws * 0.15)
  const w = ws + 2 * pad
  const top = sleeve.offsetTop + lay.top - pad
  Object.assign(clip.style, { left: `${cx - w / 2}px`, marginLeft: '0', top: `${top}px`, width: `${w}px`, height: `${lay.bottom - lay.top + 2 * pad}px` })
  for (const strap of straps)
    Object.assign(strap.style, { left: `${cx + lay.hookX - strap.offsetWidth / 2}px`, marginLeft: '0', top: `${sleeve.offsetTop + lay.top + 3 - strap.offsetHeight}px` })
  const hole = getComputedStyle(sleeve, '::before')
  return { seam: lay.slotY + 15, canvas, scene: { lay, x: w / 2, y: pad - lay.top, holeH: parseFloat(hole.height) || 11 } }
}

// Three.js solo se descarga cuando hay un pase en pantalla
let hardware: Promise<typeof import('./clipHardware')> | undefined

function paintHardware(canvas: HTMLCanvasElement, scene: HardwareScene, tilt: Tilt) {
  hardware ??= import('./clipHardware')
  void hardware.then((m) => canvas.parentElement?.classList.toggle('gl3d', m.paintClip(canvas, scene, { tx: tilt.x, ty: tilt.y })))
}

export function usePlasticTilt(root: RefObject<HTMLElement | null>, deps: string) {
  useEffect(() => {
    const el = root.current
    if (!el) return
    const sleeves = new Map<HTMLElement, { now: Tilt; to: Tilt; seed: number }>()
    el.querySelectorAll<HTMLElement>('.pass-sleeve').forEach((s, i) => sleeves.set(s, { now: { x: 0, y: 0 }, to: { x: 0, y: 0 }, seed: 1 + i * 0.37 }))
    const paint = (s: HTMLElement, t: { now: Tilt; seed: number }) => {
      const canvas = s.querySelector<HTMLCanvasElement>('.pass-gloss')
      if (!canvas) return
      const { seam, scene, canvas: hw } = placeLanyard(s)
      s.classList.toggle('gl', paintGloss(canvas, { tx: t.now.x, ty: t.now.y, seed: t.seed, seam, radius: 12 }))
      if (scene && hw) paintHardware(hw, scene, t.now)
    }
    // se repinta si cambia la funda o el pase entero (p. ej. la funda baja respecto a la anilla)
    const sized = new ResizeObserver((entries) =>
      entries.forEach((e) => {
        const s = (e.target as HTMLElement).matches('.pass-sleeve') ? (e.target as HTMLElement) : (e.target as HTMLElement).querySelector<HTMLElement>(':scope > .pass-sleeve')
        const t = s && sleeves.get(s)
        if (s && t) paint(s, t)
      }),
    )
    sleeves.forEach((_, s) => {
      sized.observe(s)
      if (s.parentElement) sized.observe(s.parentElement)
    })
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => sized.disconnect()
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
        paint(s, t)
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
      sized.disconnect()
      cancelAnimationFrame(frame)
      removeEventListener('deviceorientation', orient)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointerout', leave)
      el.removeEventListener('pointerup', lift)
      el.removeEventListener('pointercancel', lift)
    }
  }, [deps])
}
