/** Lo que tarda como mucho en esperar a que la pantalla nueva tenga contenido: mientras, la imagen está congelada. */
const PATIENCE = 160

/** Hacia dónde se va: a una sección de más abajo o de más arriba del menú, dentro y fuera de algo, o el menú lateral que se abre y empuja. Las hojas de estilo mueven la pantalla según esto. */
export type Way = 'next' | 'back' | 'in' | 'out' | 'rail' | 'sort'

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches
let turn = 0

/**
 * Cambia la pantalla con una transición: lo que lleve el mismo `view-transition-name` antes y después viaja de un sitio al otro.
 * `ready` dice si lo nuevo ya está pintado. Sin transiciones (o con «menos movimiento») cambia de golpe.
 */
export function morph(update: () => void, ready: () => boolean = () => true, way?: Way): Promise<void> {
  if (!document.startViewTransition || still() || document.hidden) {
    update()
    return Promise.resolve()
  }
  const root = document.documentElement, mine = ++turn
  if (way) root.dataset.way = way
  else delete root.dataset.way
  const change = document.startViewTransition(async () => {
    update()
    const until = performance.now() + PATIENCE
    do await new Promise((r) => setTimeout(r, 8)); while (!ready() && performance.now() < until)
  })
  // si se pulsa otra cosa a mitad, el navegador salta la animación y lo avisa como error: no lo es
  change.ready.catch(() => undefined)
  return change.finished.catch(() => undefined).then(() => { if (mine === turn) delete root.dataset.way })
}

/** Presta un nombre de transición a un elemento mientras dura el cambio. */
export function lend(el: Element | null | undefined, name: string): () => void {
  if (!(el instanceof HTMLElement)) return () => undefined
  el.style.viewTransitionName = name
  return () => { el.style.viewTransitionName = '' }
}

/** Reordena una lista a la vista: cada pieza viaja a su sitio nuevo. Las que no se ven no hace falta moverlas. */
export function shuffle(list: Element | null, update: () => void): Promise<void> {
  const seen = [...(list?.children ?? [])].filter((el) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight })
  const off = seen.map((el, i) => lend(el, `item-${i}`))
  return morph(update, undefined, 'sort').then(() => off.forEach((f) => f()))
}

let left = 0 // por dónde ibas en la lista al entrar en algo
/** Abre algo dentro de la pantalla (una ficha, un formulario): entra desde la derecha y empieza por arriba. */
export function enter(update: () => void, ready?: () => boolean): Promise<void> {
  left = scrollY
  return morph(() => { scrollTo(0, 0); update() }, ready, 'in')
}
/** Vuelve atrás: la lista reaparece por donde la dejaste. */
export function leave(update: () => void, ready: () => boolean = () => true): Promise<void> {
  const there = () => { scrollTo(0, left); return ready() && Math.abs(scrollY - left) < 2 }
  if (still()) requestAnimationFrame(() => requestAnimationFrame(there))
  return morph(update, there, 'out')
}

/** Cierra un <dialog>: se va por donde vino y, cuando ya no se ve, avisa. Si entre medias se quitó de la página, no hay nada que avisar. */
export async function gone(el: HTMLElement, done: () => void): Promise<void> {
  await Promise.allSettled(el.getAnimations().map((a) => a.finished))
  if (el.isConnected) done()
}

/** Quita una fila: se pliega y lo de abajo sube a la vez; después se borra de verdad. Si no se pudo borrar, vuelve a su sitio. */
export async function fold(el: HTMLElement | null | undefined, remove: () => Promise<unknown>): Promise<void> {
  const move = el && !still() ? el.animate(
    [{ height: `${el.offsetHeight}px`, overflow: 'clip' }, { height: '0', minHeight: '0', paddingBlock: '0', marginBlock: '0', borderBlockWidth: '0', overflow: 'clip', opacity: 0 }],
    { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' },
  ) : undefined
  await move?.finished.catch(() => undefined)
  try {
    await remove()
  } finally {
    setTimeout(() => move?.cancel(), 400) // si la fila sigue ahí (no se pudo borrar), reaparece
  }
}
