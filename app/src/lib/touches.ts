type Point = Pick<PointerEvent, 'pointerId' | 'clientX' | 'clientY'>

/** Los dedos (o el ratón) sobre un mapa o una foto: con uno se arrastra, con dos se pellizca para acercar. */
export function createTouches() {
  const on = new Map<number, { x: number; y: number }>()
  const grip = () => {
    const [a, b] = [...on.values()]
    return b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, wide: Math.hypot(a.x - b.x, a.y - b.y) } : { ...a, wide: 0 }
  }
  return {
    down: (e: Point) => void on.set(e.pointerId, { x: e.clientX, y: e.clientY }),
    up: (e: Point) => void on.delete(e.pointerId),
    fingers: () => on.size,
    /** Lo que se ha movido el agarre y cuánto se ha abierto; `x`, `y`: dónde está ahora, para acercar justo ahí. */
    move(e: Point): { dx: number; dy: number; scale: number; x: number; y: number } | undefined {
      if (!on.has(e.pointerId)) return undefined
      const was = grip()
      on.set(e.pointerId, { x: e.clientX, y: e.clientY })
      const now = grip()
      return { dx: now.x - was.x, dy: now.y - was.y, scale: was.wide > 0 && now.wide > 0 ? now.wide / was.wide : 1, x: now.x, y: now.y }
    },
  }
}
