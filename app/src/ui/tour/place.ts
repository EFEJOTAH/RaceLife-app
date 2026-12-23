export interface Box { left: number; top: number; width: number; height: number }
const GAP = 20
const EDGE = 12

/** Dónde cabe la nota sin tapar lo que señala: a la derecha, debajo, a la izquierda o encima. Si no cabe en ningún lado, abajo. */
export function placeCard(target: Box | undefined, card: { width: number; height: number }, view: { width: number; height: number }): { left: number; top: number } {
  const clampX = (x: number) => Math.max(EDGE, Math.min(x, view.width - card.width - EDGE))
  const clampY = (y: number) => Math.max(EDGE, Math.min(y, view.height - card.height - EDGE))
  if (!target) return { left: clampX((view.width - card.width) / 2), top: clampY((view.height - card.height) / 2) }
  const right = target.left + target.width
  const bottom = target.top + target.height
  const midX = clampX(target.left + target.width / 2 - card.width / 2)
  const midY = clampY(target.top + target.height / 2 - card.height / 2)
  if (view.width - right >= card.width + GAP + EDGE) return { left: right + GAP, top: midY }
  if (view.height - bottom >= card.height + GAP + EDGE) return { left: midX, top: bottom + GAP }
  if (target.left >= card.width + GAP + EDGE) return { left: target.left - GAP - card.width, top: midY }
  if (target.top >= card.height + GAP + EDGE) return { left: midX, top: target.top - GAP - card.height }
  return { left: clampX((view.width - card.width) / 2), top: view.height - card.height - EDGE }
}
