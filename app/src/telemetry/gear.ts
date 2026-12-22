/**
 * Marcha en texto («R», «N», «1»…) a partir del número que manda cada juego.
 * Assetto Corsa (y Competizione, Rally, EVO) BeamNG y Richard Burns Rally la mandan desplazada una unidad: 0 es marcha atrás, 1 punto muerto y 2 la primera.
 * El resto (iRacing, rFactor 2, Le Mans Ultimate, RaceRoom, Automobilista 2, Gran Turismo 7) usan −1 marcha atrás, 0 punto muerto y 1 la primera.
 */
export function gearLabel(game: string | undefined, raw: number | undefined): string {
  if (raw === undefined || !Number.isFinite(raw)) return '–'
  const g = /^(assetto corsa|beamng|richard burns)/i.test(game ?? '') ? raw - 1 : raw
  if (g < -1 || g > 12) return '–' // valor que no es una marcha (p. ej. «sin dato» de algunos juegos)
  return g === -1 ? 'R' : g === 0 ? 'N' : String(g)
}
