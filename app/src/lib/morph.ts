/** Lo que tarda como mucho en esperar a que la pantalla nueva tenga contenido: mientras, la imagen está congelada. */
const PATIENCE = 160

/**
 * Cambia la pantalla con una transición: lo que lleve el mismo `view-transition-name` antes y después viaja de un sitio al otro.
 * `ready` dice si lo nuevo ya está pintado. Sin transiciones (o con «menos movimiento») cambia de golpe.
 */
export function morph(update: () => void, ready: () => boolean = () => true): Promise<void> {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden) {
    update()
    return Promise.resolve()
  }
  const change = document.startViewTransition(async () => {
    update()
    const until = performance.now() + PATIENCE
    do await new Promise((r) => setTimeout(r, 8)); while (!ready() && performance.now() < until)
  })
  // si se pulsa otra cosa a mitad, el navegador salta la animación y lo avisa como error: no lo es
  change.ready.catch(() => undefined)
  return change.finished.catch(() => undefined)
}

/** Presta un nombre de transición a un elemento mientras dura el cambio. */
export function lend(el: Element | null | undefined, name: string): () => void {
  if (!(el instanceof HTMLElement)) return () => undefined
  el.style.viewTransitionName = name
  return () => { el.style.viewTransitionName = '' }
}
