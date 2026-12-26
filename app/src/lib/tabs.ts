/** Lo que va detrás de las pestañas: los hermanos siguientes, subiendo hasta encontrar alguno. */
function behind(tabs: Element): HTMLElement[] {
  let el: Element | null = tabs
  while (el && !el.nextElementSibling && el.parentElement?.tagName !== 'MAIN') el = el.parentElement
  const out: HTMLElement[] = []
  for (let next = el?.nextElementSibling; next && out.length < 6; next = next.nextElementSibling) if (next instanceof HTMLElement) out.push(next)
  return out
}

/** En el móvil las pestañas van en una fila que se arrastra: la elegida, siempre a la vista. */
function showChosen(): void {
  for (const tab of document.querySelectorAll('main :is([role="tablist"], .tk-tabs, .locs-kinds) > :is([aria-selected="true"], [aria-current])')) {
    const row = tab.parentElement!
    if (row.scrollWidth <= row.clientWidth) continue
    const t = tab.getBoundingClientRect(), r = row.getBoundingClientRect()
    row.scrollTo({ left: row.scrollLeft + t.left - r.left - (r.width - t.width) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }
}

/**
 * Al cambiar de pestaña, lo de debajo entra desde el lado de la que se pulsa: a la derecha, desde la derecha.
 * Un solo oyente para todas las filas de pestañas de la app; con el teclado cambia al momento.
 */
export function watchTabs(): () => void {
  const onClick = (e: MouseEvent) => {
    const tab = e.target instanceof Element ? e.target.closest('[role="tablist"] > *, .tk-tabs > *, .locs-kinds > *') : null
    const tabs = tab?.parentElement
    if (!tab || !(tabs instanceof HTMLElement) || !e.detail) return
    setTimeout(showChosen, 60)
    const all = [...tabs.children]
    const step = all.indexOf(tab) - all.findIndex((t) => t.matches('[aria-selected="true"], [aria-current]'))
    if (!step) return
    const from = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'none' : `translateX(${step > 0 ? 18 : -18}px)`
    const until = performance.now() + 300
    const enter = () => {
      if (!tabs.isConnected) return
      const parts = tab.matches('[aria-selected="true"], [aria-current]') ? behind(tabs) : []
      // lo nuevo puede tardar un par de fotogramas en leerse de la base de datos
      if (!parts.length) return void (performance.now() < until && requestAnimationFrame(enter))
      for (const part of parts) part.animate([{ opacity: 0, transform: from }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' })
    }
    requestAnimationFrame(enter)
  }
  const onRoute = () => void setTimeout(showChosen, 300) // la pantalla nueva tarda un momento en estar
  addEventListener('click', onClick, true)
  addEventListener('hashchange', onRoute)
  return () => { removeEventListener('click', onClick, true); removeEventListener('hashchange', onRoute) }
}
