import { readText, writeText } from './store'

/** Cuánto se inclina algo, de −1 a 1: x hacia la derecha, y hacia ti. */
export type Tilt = { x: number; y: number }

const KEY = 'racelife-giroscopio'
const FULL = 22 // grados con los que se llega al tope
const DRIFT = 0.004 // lo que se corrige el centro con cada lectura: en unos segundos, tu postura nueva es la recta
const RAD = Math.PI / 180
export const clampTilt = (v: number) => Math.max(-1, Math.min(1, v))

/**
 * Grados que está girado el móvil como un volante (roll) y echado hacia atrás (pitch), con la pantalla de pie o apaisada (`angle`).
 * Sale de hacia dónde cae la gravedad: beta y gamma por separado saltan de signo cuando el móvil está de pie.
 */
export function leanOf(beta: number, gamma: number, angle: number): { roll: number; pitch: number } {
  const x = -Math.cos(beta * RAD) * Math.sin(gamma * RAD), y = Math.sin(beta * RAD), z = Math.cos(beta * RAD) * Math.cos(gamma * RAD)
  const c = Math.cos(angle * RAD), s = Math.sin(angle * RAD)
  const side = x * c - y * s, up = x * s + y * c
  return { roll: -Math.asin(clampTilt(side)) / RAD, pitch: Math.atan2(up, z) / RAD }
}

/** Mide desde cómo sostienes el móvil, sea cual sea la postura. */
export function createLevel() {
  let base: { roll: number; pitch: number } | undefined
  return (l: { roll: number; pitch: number }): Tilt => {
    base ??= l
    base = { roll: base.roll + (l.roll - base.roll) * DRIFT, pitch: base.pitch + (l.pitch - base.pitch) * DRIFT }
    const r = (v: number) => Math.round(clampTilt(v / FULL) * 100) / 100
    return { x: r(l.roll - base.roll), y: r(l.pitch - base.pitch) }
  }
}

type Orientation = { requestPermission?: () => Promise<'granted' | 'denied'> }
const sensor = () => (globalThis as { DeviceOrientationEvent?: Orientation }).DeviceOrientationEvent

/** ¿Tiene sentido aquí? Un móvil o tableta con sensor, y sin «reducir movimiento». */
export const tiltAvailable = () => !!sensor() && matchMedia('(pointer: coarse)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches
export const tiltOn = () => readText(KEY) !== 'off'

const watchers = new Set<(t: Tilt) => void>()
let level = createLevel()
let listening = false
let granted = false

const read = (e: DeviceOrientationEvent) => {
  if (e.beta === null || e.gamma === null) return
  const t = level(leanOf(e.beta, e.gamma, screen.orientation?.angle ?? 0))
  watchers.forEach((w) => w(t))
}
const turned = () => { level = createLevel() } // al girar la pantalla, la postura es otra
/** El sensor solo está encendido mientras algo en pantalla lo usa: si no, gastaría batería para nada. */
function update() {
  const wanted = watchers.size > 0 && tiltAvailable() && tiltOn() && (granted || !sensor()?.requestPermission)
  if (wanted === listening) return
  listening = wanted
  const change = wanted ? addEventListener : removeEventListener
  level = createLevel()
  change('deviceorientation', read as EventListener)
  change('orientationchange', turned)
  if (!wanted) watchers.forEach((w) => w({ x: 0, y: 0 }))
}

/** El móvil solo deja pedir permiso al tocar la pantalla. Sin respuesta (el toque no le ha valido), se volverá a pedir. */
async function ask(): Promise<'granted' | 'denied' | undefined> {
  const s = sensor()
  if (!s?.requestPermission || granted) return 'granted'
  const said = await s.requestPermission().catch(() => undefined)
  granted = said === 'granted'
  update()
  return said
}
/** Un toque normal en una pantalla que lo usa: se pregunta una vez, y si dices que no, se deja apagado. */
const firstTap = () => {
  if (!watchers.size || granted || !tiltAvailable() || !tiltOn()) return
  void ask().then((said) => { if (said === 'denied') writeText(KEY, 'off') })
}

/** Avisa de cada inclinación mientras dure la suscripción. Devuelve cómo dejarlo. */
export function watchTilt(fn: (t: Tilt) => void): () => void {
  watchers.add(fn)
  if (watchers.size === 1 && sensor()?.requestPermission) addEventListener('click', firstTap)
  update()
  return () => {
    watchers.delete(fn)
    if (!watchers.size) removeEventListener('click', firstTap)
    update()
  }
}

/** El interruptor de Ajustes. Devuelve cómo queda: encenderlo puede necesitar el permiso del iPhone. */
export async function setTilt(on: boolean): Promise<boolean> {
  const ok = on && (await ask()) === 'granted'
  writeText(KEY, ok ? '' : 'off')
  update()
  return ok
}
