// Ventana de temperatura y presión de trabajo del neumático, portada de PremiumTyres de AiMotor (TempWindow, PsiWindow, HeatOf).
// Sin saber nada más se usa la de AiMotor, 70–100 °C; con el juego y la categoría, tyreWindowFor la afina.

export type Heat = 'cold' | 'inWindow' | 'warm' | 'hot'

export const TEMP_WINDOW = { lowC: 70, highC: 100 }
export const PRESSURE_WINDOW_ACC = { lowPsi: 26, highPsi: 27 }
export const PRESSURE_WINDOW = { lowPsi: 26, highPsi: 28 }

/** Frío, en ventana, caliente (hasta 15 °C por encima) o sobrecalentado. */
export function heatOf(tempC: number, w = TEMP_WINDOW): Heat {
  if (tempC < w.lowC) return 'cold'
  if (tempC <= w.highC) return 'inWindow'
  if (tempC <= w.highC + 15) return 'warm'
  return 'hot'
}

export type PressureLevel = 'low' | 'inWindow' | 'high'
export const pressureLevel = (psi: number, w = PRESSURE_WINDOW): PressureLevel => (psi < w.lowPsi ? 'low' : psi > w.highPsi ? 'high' : 'inWindow')

export interface TyreWindow { lowC: number; highC: number; lowPsi?: number; highPsi?: number; maxSpread?: number }

/**
 * La ventana que toca según el juego y la categoría (o el nombre del coche). Por categoría, las mismas cifras orientativas
 * que sabe la radio (ai/motorsport.ts); por juego, solo lo que está publicado. `lowPsi` es presión en caliente.
 */
export function tyreWindowFor(game = '', car = ''): TyreWindow {
  // ACC (notas de física 1.9): 26–27 psi en caliente y no más de 15 grados entre dentro y fuera
  if (/competizione/i.test(game)) return { ...TEMP_WINDOW, ...PRESSURE_WINDOW_ACC, maxSpread: 15 }
  if (/iracing/i.test(game) && /gt3/i.test(car)) return { lowC: 80, highC: 90 }
  if (/le mans ultimate/i.test(game) && /lmp3|gt3/i.test(car)) return { lowC: 80, highC: 95 } // en carrera, a ritmo, un GT3 va de 80 a 90
  if (/\bf4\b|formula 4/i.test(car)) return { lowC: 65, highC: 90 }
  if (/\bf1\b|formula 1/i.test(car)) return { lowC: 90, highC: 110 }
  if (/\bf[23]\b|formula [23]/i.test(car)) return { lowC: 75, highC: 100 }
  if (/lmp3|gt3/i.test(car)) return { lowC: 70, highC: 95 }
  if (/gt4/i.test(car)) return { lowC: 70, highC: 90 }
  if (/gte|gt2|hyper|lmh|lmdh|gtp|lmp/i.test(car)) return { lowC: 75, highC: 100 }
  return TEMP_WINDOW
}
