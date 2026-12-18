// Ventana de temperatura y presión de trabajo del neumático, portada de PremiumTyres de AiMotor (TempWindow, PsiWindow, HeatOf).
// RaceLife solo habla de Assetto Corsa (AC, ACC, AC EVO, AC Rally): todas usan la ventana por defecto de AiMotor, 70–100 °C.

export type Heat = 'cold' | 'inWindow' | 'warm' | 'hot'

export const TEMP_WINDOW = { lowC: 70, highC: 100 }
export const PRESSURE_WINDOW_ACC = { lowPsi: 26, highPsi: 27.5 }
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
