import type { Circuit, Vehicle } from './types'

/** Categorías de la primera versión: los datos antiguos las guardan con estas claves y se siguen enseñando en español. */
const LEGACY_CATEGORY_LABEL: Record<string, string> = {
  car: 'Coche',
  motorcycle: 'Moto',
  truck: 'Camión',
  bus: 'Autobús',
  van: 'Furgoneta',
  tractor: 'Tractor',
  heavy: 'Maquinaria pesada',
  rally: 'Rally',
  touring: 'Turismo (competición)',
  gt3: 'GT3',
  gt4: 'GT4',
  lmp2: 'LMP2',
  other: 'Otro',
}

const MAX_SIMULATORS = 10

/** Sin mayúsculas, sin tildes y sin espacios de los bordes: «Camión» y «camion» son lo mismo. */
const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()

/** Nombre para enseñar: las claves antiguas en español, y lo escrito a mano tal cual. */
export function categoryLabel(category?: string): string {
  const t = (category ?? '').trim()
  return LEGACY_CATEGORY_LABEL[t] ?? t
}

/** Clave para comparar categorías: «car» (antigua) y «Coche» (escrita) coinciden. */
export const categoryKey = (category?: string): string => fold(categoryLabel(category))

/** Lista sin repetidos (sin distinguir mayúsculas ni tildes), con la primera grafía vista, ordenada. */
function unique(values: Iterable<string | undefined>): string[] {
  const seen = new Map<string, string>()
  for (const raw of values) {
    const t = (raw ?? '').trim()
    if (t && !seen.has(fold(t))) seen.set(fold(t), t)
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'es'))
}

/** Las categorías que ya has usado en tu garaje (para sugerirlas al crear otro vehículo). */
export function distinctCategories(vehicles: readonly Vehicle[]): string[] {
  return unique(vehicles.map((v) => categoryLabel(v.category)))
}

/** Las subcategorías usadas, dentro de una categoría si se indica. */
export function distinctSubcategories(vehicles: readonly Vehicle[], category?: string): string[] {
  const key = category ? categoryKey(category) : undefined
  return unique(vehicles.filter((v) => key === undefined || categoryKey(v.category) === key).map((v) => v.subcategory))
}

/** Simuladores de tus vehículos y de tus circuitos, para sugerirlos. */
export function distinctSimulators(vehicles: readonly Vehicle[], circuits: readonly Circuit[]): string[] {
  return unique([...vehicles.flatMap((v) => v.simulators ?? []), ...circuits.map((c) => c.sim)])
}

/** Limpia la lista de simuladores escrita en el formulario: sin vacíos ni repetidos y como mucho 10. */
export function normalizeSimulators(list: readonly string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of list) {
    const t = raw.trim()
    if (t && !seen.has(fold(t))) {
      seen.add(fold(t))
      out.push(t)
    }
  }
  return out.slice(0, MAX_SIMULATORS)
}

export interface VehicleFilter {
  category?: string
  subcategory?: string
  simulator?: string
}

export function vehicleMatches(v: Vehicle, f: VehicleFilter): boolean {
  return (
    (!f.category || categoryKey(v.category) === categoryKey(f.category)) &&
    (!f.subcategory || fold(v.subcategory ?? '') === fold(f.subcategory)) &&
    (!f.simulator || (v.simulators ?? []).some((s) => fold(s) === fold(f.simulator ?? '')))
  )
}
