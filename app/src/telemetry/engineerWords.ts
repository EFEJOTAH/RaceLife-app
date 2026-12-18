// La voz del ingeniero: las frases en español del informe de AiMotor (SpanishText y SpanishEngineerReportWords), sin IA.

const SMALL = ['cero', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve']

/** Redondeo con coma decimal, como RadioNumbers.Format. */
export const num = (v: number, decimals = 1): string => (Math.round((v + Number.EPSILON) * 10 ** decimals) / 10 ** decimals).toFixed(decimals).replace('.', ',')
export const num2 = (v: number): string => num(v, 2)

/** Un hueco o una diferencia: «una décima», «cuatro décimas», «1,2 segundos». */
export function gap(seconds: number): string {
  const v = Math.abs(seconds) + 1e-9
  const cent = Math.round(v * 100)
  if (cent < 1) return 'una centésima'
  if (cent < 10) return cent === 1 ? 'una centésima' : `${SMALL[cent]} centésimas`
  const dec = Math.round(v * 10)
  if (dec < 10) return dec === 1 ? 'una décima' : `${SMALL[dec]} décimas`
  return `${num(Math.round(v * 10) / 10)} segundos`
}

/** Un tiempo de vuelta: «1:26,2». */
export function lapTime(seconds: number): string {
  const t = Math.round(Math.round(seconds * 1000) / 100) / 10
  const min = Math.floor(t / 60), s = t - min * 60
  const text = num(s)
  return min === 0 ? text : s < 10 ? `${min}:0${text}` : `${min}:${text}`
}

/** Para la voz: «1 minuto, 26 con 9», que el sintetizador lee sin equivocarse con los dos puntos. */
export function spokenLapTime(seconds: number): string {
  const t = Math.round(Math.round(seconds * 1000) / 100)
  const min = Math.floor(t / 600), s = Math.floor(t / 10) % 60, d = t % 10
  return `${min ? `${min} ${min === 1 ? 'minuto' : 'minutos'}, ` : ''}${s} con ${d}`
}

export const laps = (n: number): string => (n === 2 ? 'dos vueltas' : n === 1 ? 'una vuelta' : `${n} vueltas`)
export const missing = (n: number): string => (n === 1 ? 'falta una' : `faltan ${n}`)

export type Wheel = 'FL' | 'FR' | 'RL' | 'RR'
export const wheelName = (w: Wheel): string => ({ FL: 'delantero izquierdo', FR: 'delantero derecho', RL: 'trasero izquierdo', RR: 'trasero derecho' })[w]
export type WheelValues = { FL?: number; FR?: number; RL?: number; RR?: number }

/** «delanteros 80 y 82, traseros 90 y 91», o las que se conozcan. */
export function wheelList(v: WheelValues, decimals: number): string {
  const f = (d: number) => num(d, decimals)
  if (v.FL !== undefined && v.FR !== undefined && v.RL !== undefined && v.RR !== undefined) return `delanteros ${f(v.FL)} y ${f(v.FR)}, traseros ${f(v.RL)} y ${f(v.RR)}`
  return (['FL', 'FR', 'RL', 'RR'] as Wheel[]).filter((w) => v[w] !== undefined).map((w) => `${wheelName(w)} ${f(v[w]!)}`).join(', ')
}

export type Tyre = 'superSoft' | 'soft' | 'medium' | 'hard' | 'intermediate' | 'wet'
export const forTyre = (t?: Tyre): string =>
  t === undefined ? '' : ` para ${{ superSoft: 'los superblandos', soft: 'los blandos', medium: 'los medios', hard: 'los duros', intermediate: 'los intermedios', wet: 'los neumáticos de lluvia' }[t]}`

export type GapTrend = 'none' | 'inPit' | 'opening' | 'closing'
export type PaceTrend = 'steady' | 'gaining' | 'losing'
export type Consistency = 'unknown' | 'inconsistent' | 'uneven' | 'consistent' | 'veryConsistent'
export type Water = 'dry' | 'damp' | 'wet' | 'veryWet'
export type WaterTrend = 'steady' | 'drying' | 'gettingWetter'
export type TyreCall = 'none' | 'wets' | 'inters' | 'slicks'

export const words = {
  lastLap: (s: number, spoken = false) => `Última vuelta ${spoken ? spokenLapTime(s) : lapTime(s)}.`,
  bestLapJustSet: () => 'Es tu mejor vuelta.',
  deltaToBest: (off: number) => `A ${gap(off)} de tu mejor vuelta.`,
  invalidLap: () => 'Vuelta inválida.',
  mostLostAt: (corner: number | string, lost: number) => `Donde más pierdes es en ${typeof corner === 'number' ? `la curva ${corner}` : corner}: ${gap(lost)}.`,
  bestLap: (s: number) => `Tu mejor vuelta es ${lapTime(s)}.`,
  position: (p: number) => `Vas en P${p}.`,
  leading: () => 'Lideras la carrera.',
  gapAhead: (s: number, name: string | undefined, trend: GapTrend, trendS: number) =>
    `${name ? `${name} por delante` : 'Coche por delante'} a ${gap(s)}${trend === 'inPit' ? ', está en boxes' : trend === 'opening' ? `, pierdes ${gap(trendS)} por vuelta` : trend === 'closing' ? `, le recortas ${gap(trendS)} por vuelta` : ''}.`,
  gapBehind: (s: number, name: string | undefined, trend: GapTrend, trendS: number) =>
    `${name ? `${name} por detrás` : 'Coche por detrás'} a ${gap(s)}${trend === 'inPit' ? ', está en boxes' : trend === 'opening' ? `, te alejas ${gap(trendS)} por vuelta` : trend === 'closing' ? `, te recorta ${gap(trendS)} por vuelta` : ''}.`,
  gapToLeader: (s: number) => `A ${gap(s)} del líder.`,
  fuel: (l: number, energy: boolean, lapsToGo: number | undefined, isShort: boolean, saveLitresPerLap?: number) =>
    `${energy ? 'Energía' : 'Combustible'} para ${num(l)} vueltas${lapsToGo === undefined ? '' : `, ${missing(lapsToGo)}`}.${saveLitresPerLap !== undefined ? ` Vamos justos: ${num2(saveLitresPerLap)} litros por vuelta.` : isShort ? ' Vamos justos, ahorra combustible.' : ''}`,
  fuelAlert: (l: number, energy: boolean, lapsToGo: number | undefined, save: boolean) =>
    `${energy ? 'Energía' : 'Combustible'} para ${num(l)} vueltas${lapsToGo === undefined ? '' : `, ${missing(lapsToGo)}`}${save ? ': ahorra' : ''}.`,
  tyreMostWorn: (w: Wheel, percentLeft: number, percentPerLap?: number) =>
    `El neumático ${wheelName(w)} es el más desgastado, le queda un ${percentLeft} por ciento${percentPerLap === undefined ? '' : `, ${num(percentPerLap)} por ciento por vuelta`}.`,
  tyreWear: (worn: number) => `Desgaste de neumáticos al ${worn} por ciento.`,
  tyreWearAlert: (w: Wheel, percentLeft: number) => `El neumático ${wheelName(w)} baja al ${percentLeft} por ciento.`,
  tyresColdAlert: (w: Wheel, under: number, raisePressures: boolean) =>
    `Neumáticos todavía fríos. El neumático ${wheelName(w)} está ${under} ${under === 1 ? 'grado' : 'grados'} por debajo de su temperatura de trabajo.${raisePressures ? ' Sube las presiones en la parada.' : ''}`,
  tyreTemperatures: (v: WheelValues) => `Temperaturas de neumáticos: ${wheelList(v, 0)} grados.`,
  brakeTemperatures: (v: WheelValues) => `Frenos: ${wheelList(v, 0)} grados.`,
  tyrePressures: (v: WheelValues, unit: 'psi' | 'kpa') => `Presiones: ${wheelList(v, unit === 'psi' ? 1 : 0)} ${unit === 'psi' ? 'psi' : 'kilopascales'}.`,
  finalLap: () => 'Última vuelta.',
  lapsToGo: (n: number) => (n !== 1 ? `Faltan ${n} vueltas.` : 'Falta una vuelta.'),
  minutesToGo: (n: number) => (n !== 1 ? `Faltan ${n} minutos.` : 'Falta un minuto.'),
  hoursToGo: (h: number) => `Faltan ${num(h)} horas.`,
  boxThisLap: (t?: Tyre) => `Box esta vuelta${forTyre(t)}.`,
  boxNextLap: (t?: Tyre) => `Box la próxima vuelta${forTyre(t)}.`,
  boxInLaps: (n: number, t?: Tyre) => `Box dentro de ${laps(n)}${forTyre(t)}.`,
  noMoreStops: () => 'No hay más paradas, hasta la bandera.',
  stayOut: (stopLap?: number) => (stopLap !== undefined ? `Sigue fuera, la parada es en la vuelta ${stopLap}.` : 'Sigue fuera.'),
  nextStop: (lap: number, t?: Tyre) => `Próxima parada en la vuelta ${lap}${forTyre(t)}.`,
  trackTemperature: (trackC: number, trend: 'steady' | 'falling' | 'rising', airC?: number) =>
    `Pista a ${trackC} grados${trend === 'falling' ? ', bajando' : trend === 'rising' ? ', subiendo' : ''}${airC === undefined ? '' : `, aire ${airC}`}.`,
  stint: (n: number, avgS: number | undefined, c: Consistency, trend: PaceTrend, trendS: number) =>
    `Stint de ${laps(n)}${avgS === undefined ? '' : `, media ${lapTime(avgS)}`}${{ unknown: '', inconsistent: ', irregular', uneven: ', algo irregular', consistent: ', regular', veryConsistent: ', muy regular' }[c]}${trend === 'gaining' ? `, ganas ${gap(trendS)} por vuelta` : trend === 'losing' ? `, pierdes ${gap(trendS)} por vuelta` : ''}.`,
  trackCondition: (water: Water, trend: WaterTrend, raining: boolean, call: TyreCall) =>
    `${{ dry: 'Pista seca', damp: 'Pista húmeda', wet: 'Pista mojada', veryWet: 'Pista muy mojada' }[water]}${trend === 'drying' ? ', se está secando' : trend === 'gettingWetter' ? ', cada vez más mojada' : ''}${raining ? ', llueve' : ''}.${{ none: '', wets: ' Box para los neumáticos de lluvia.', inters: ' Box para los intermedios.', slicks: ' Box para los slicks.' }[call]}`,
  raining: () => 'Está lloviendo.',
  damage: (costSPerLap?: number, repairS?: number) =>
    costSPerLap !== undefined ? (repairS !== undefined ? `El daño nos cuesta ${gap(costSPerLap)} por vuelta, reparación de ${repairS} segundos.` : `El daño nos cuesta ${gap(costSPerLap)} por vuelta.`) : `Tenemos daños, reparación de ${repairS} segundos.`,
  carBehindClose: (s: number, name?: string) => (name ? `${name} a ${gap(s)} por detrás de ti.` : `Coche detrás a ${gap(s)}.`),
  fasterCarBehind: (s: number, phase: 'push' | 'out' | 'other') =>
    `Coche más rápido${phase === 'push' ? ' en vuelta rápida' : phase === 'out' ? ' en vuelta de salida' : ''} acercándose, a ${gap(s)} por detrás.`,
  carAheadInRange: (s: number, name?: string) => (name ? `${name} a ${gap(s)} por delante, estás a tiro.` : `Coche delante a ${gap(s)}, estás a tiro.`),
  rivalInPitLane: (r: string) => `${r} está ahora en el pit lane.`,
  rivalOutOfPits: (r: string, gapS: number | undefined, ahead: boolean) =>
    gapS === undefined ? `${r} sale de boxes.` : `${r} sale de boxes, a ${gap(gapS)} por ${ahead ? 'delante' : 'detrás'} de ti.`,
  rivalIntoPits: (r: string, lap: number | undefined, rejoinS: number | undefined, rejoinAhead: boolean) => {
    const t = lap !== undefined ? `${r} entra en boxes, vuelta ${lap}.` : `${r} entra en boxes.`
    return rejoinS === undefined ? t : `${t} Debería salir aproximadamente a ${gap(rejoinS)} por ${rejoinAhead ? 'delante' : 'detrás'} de ti.`
  },
}
