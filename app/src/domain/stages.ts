import { inferClass } from './classify'
import type { Activity, Circuit, Vehicle } from './types'

const key = (s?: string) => (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '')
const RALLY_CLASSES = new Set(['rally1', 'rally2', 'rally3', 'rally4', 'rally5', 'wrc', 'grupob', 'grupoa'])

/** Coche de rally: lo dice su subcategoría o su clase, o su propio nombre («i20 N Rally2»). */
export const isRallyCar = (v: Vehicle): boolean =>
  key(v.subcategory) === 'rally' || key(v.category).startsWith('rally') || RALLY_CLASSES.has(key(v.category)) || inferClass(v.make, v.model, v.version)?.subcategory === 'Rally'

/** Los circuitos que son tramos (de rally, de monte…). */
export const stageCircuitIds = (circuits: readonly Circuit[]): Set<string> => new Set(circuits.filter((c) => c.kind === 'stage').map((c) => c.id))

/** Etapas completadas en una actividad hecha en un tramo: una por cada tiempo apuntado (o las puestas a mano; si no dice nada, una). */
export const stagesIn = (a: Activity): number => a.lapTimes?.length ?? a.laps ?? 1

/** Etapas completadas en total: las pasadas por tramos de esas actividades. */
export function stageCount(acts: readonly Activity[], stageIds: ReadonlySet<string>): number {
  return acts.reduce((n, a) => (a.circuitId && stageIds.has(a.circuitId) ? n + stagesIn(a) : n), 0)
}
