// Categoría (clase) y subcategoría (disciplina) de un coche. Las listas fijan cómo se escriben, para que el garaje agrupe bien
// («Rally2» y «rally 2» son la misma), y las reglas leen la clase de competición del propio nombre del modelo, sin depender de la IA.

export const CATEGORIES = [
  'Utilitario', 'Compacto', 'Berlina', 'Familiar', 'Monovolumen', 'SUV', 'Todoterreno', 'Pick-up', 'Furgoneta', 'Coupé', 'Descapotable', 'Deportivo', 'Superdeportivo', 'Hiperdeportivo', 'Clásico',
  'Rally1', 'Rally2', 'Rally3', 'Rally4', 'Rally5', 'WRC', 'Grupo B', 'Grupo A', 'GT3', 'GT4', 'GT2', 'GTE', 'GT1', 'TCR', 'LMP1', 'LMP2', 'LMP3', 'LMDh', 'Hypercar', 'DTM', 'Fórmula 1', 'NASCAR',
] as const
export const SUBCATEGORIES = ['Rally', 'GT', 'Turismos', 'Resistencia', 'Monoplazas', 'Óvalo', 'Drift', 'Rallycross', 'Hot hatch', 'Muscle car', 'Clásico', 'Eléctrico', 'Híbrido'] as const

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '')

/** Escribe un valor como figura en la lista («rally 2» → «Rally2»); si no está en la lista se deja tal cual. */
export function canonical(value: string, list: readonly string[]): string {
  const k = fold(value)
  return list.find((x) => fold(x) === k) ?? value
}

// [patrón en el nombre, categoría, subcategoría]; el primero que coincide gana (de más a menos específico)
const RULES: ReadonlyArray<readonly [RegExp, string, string]> = [
  [/\brally ?1\b/i, 'Rally1', 'Rally'],
  [/\brally ?2\b|\bR5\b/i, 'Rally2', 'Rally'],
  [/\brally ?3\b/i, 'Rally3', 'Rally'],
  [/\brally ?4\b|\bR4\b/i, 'Rally4', 'Rally'],
  [/\brally ?5\b/i, 'Rally5', 'Rally'],
  [/\bwrc\b|\bworld rally car\b/i, 'WRC', 'Rally'],
  [/\bgr(?:ou)?pe? ?b\b|\bgroup ?b\b/i, 'Grupo B', 'Rally'],
  [/\bgr(?:ou)?pe? ?a\b|\bgroup ?a\b/i, 'Grupo A', 'Rally'],
  [/\bgt ?3\b/i, 'GT3', 'GT'],
  [/\bgt ?4\b/i, 'GT4', 'GT'],
  [/\bgt ?2\b/i, 'GT2', 'GT'],
  [/\bgte\b/i, 'GTE', 'GT'],
  [/\bgt ?1\b/i, 'GT1', 'GT'],
  [/\btcr\b/i, 'TCR', 'Turismos'],
  [/\bdtm\b/i, 'DTM', 'Turismos'],
  [/\blmp ?1\b/i, 'LMP1', 'Resistencia'],
  [/\blmp ?2\b/i, 'LMP2', 'Resistencia'],
  [/\blmp ?3\b/i, 'LMP3', 'Resistencia'],
  [/\blmdh\b/i, 'LMDh', 'Resistencia'],
  [/\bhypercar\b/i, 'Hypercar', 'Resistencia'],
  [/\bnascar\b/i, 'NASCAR', 'Óvalo'],
  [/\bf(?:ormula|órmula)? ?1\b|\bf1\b/i, 'Fórmula 1', 'Monoplazas'],
]

/** Clase de competición que delata el nombre («i20 N Rally2», «911 GT3 R»), o undefined si el nombre no dice nada. */
export function inferClass(...names: Array<string | undefined>): { category: string; subcategory: string } | undefined {
  const text = names.filter(Boolean).join(' ')
  const hit = RULES.find(([re]) => re.test(text))
  return hit ? { category: hit[1], subcategory: hit[2] } : undefined
}
