import { useEffect, useRef, useState } from 'preact/hooks'

/** El ancho real de un elemento, para dibujar en píxeles y que ni textos ni trazos se deformen. */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null), [width, setWidth] = useState(0)
  useEffect(() => {
    let next = 0
    // en el fotograma siguiente: lo que se dibuja puede cambiar el alto y sacar la barra de desplazamiento
    const see = new ResizeObserver(([e]) => { cancelAnimationFrame(next); next = requestAnimationFrame(() => setWidth(Math.round(e.contentRect.width))) })
    see.observe(ref.current!)
    return () => { see.disconnect(); cancelAnimationFrame(next) }
  }, [])
  return [ref, width] as const
}
