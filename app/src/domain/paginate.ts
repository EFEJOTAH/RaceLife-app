export const PAGE_SIZE = 10

/** Número de páginas para `total` elementos (siempre al menos una). */
export const pageCount = (total: number, size = PAGE_SIZE): number => Math.max(1, Math.ceil(total / size))

/** Los elementos de la página `page` (empieza en 1; una fuera de rango se lleva a la última o a la primera). */
export function pageOf<T>(items: readonly T[], page: number, size = PAGE_SIZE): T[] {
  const p = Math.min(Math.max(1, Math.floor(page) || 1), pageCount(items.length, size))
  return items.slice((p - 1) * size, p * size)
}
