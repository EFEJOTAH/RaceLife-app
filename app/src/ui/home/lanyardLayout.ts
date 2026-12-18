/**
 * Proporciones del herraje del cordón, medidas en los pases de DiRT 2 y escaladas al ancho de la ranura (ws):
 * la ranura está a 1/3 de su ancho bajo el canto de la funda; la anilla (0,86 de la ranura) sujeta la funda: su fondo pasa por el agujero,
 * la mitad izquierda va por delante del plástico y la derecha por detrás, y por arriba sale por encima del canto; el mosquetón mide 0,4 de la ranura,
 * y encima van el giratorio, el ojo ancho como la cinta y la cinta cosida plana doblada por él.
 * Todo en píxeles: y respecto al canto de arriba de la funda (negativo = por encima), x respecto al centro de la ranura.
 */
export type LanyardLayout = ReturnType<typeof lanyardLayout>

export function lanyardLayout(ws: number, ribbonW: number) {
  const tube = 0.065 * ws // grosor de la anilla
  const ry = 0.43 * ws - tube // radio hasta el centro del tubo
  const turn = (50 * Math.PI) / 180 // la anilla atraviesa la funda: girada sobre el eje vertical, media por delante y media por detrás
  const rx = ry * Math.cos(turn) // radio aparente de frente
  const slotY = 0.34 * ws
  const ringY = slotY - ry // la funda cuelga de la anilla: el fondo de la anilla pasa por el agujero
  const ringX = 0
  const ringZ = 0
  const ringTop = ringY - ry // centro del tubo arriba de la anilla: ahí engancha el mosquetón
  const hookR = Math.max(1.6 * tube, 0.075 * ws) // radio de la curva del mosquetón
  const hookLen = 0.4 * ws
  const hookTop = ringTop - hookLen
  const hookX = ringX - hookR * Math.sin(turn)
  const hookZ = ringZ - hookR * Math.cos(turn)
  const barrelH = 0.06 * ws
  const eyeTube = 0.022 * ws
  const eyeH = 0.1 * ws
  const eyeBottom = hookTop - barrelH - 0.03 * ws
  const barY = eyeBottom - eyeH + eyeTube // barra de arriba del ojo: por ella se dobla la cinta
  const sewnH = 0.55 * ribbonW
  const sewnTop = barY - sewnH
  return {
    ws, ribbonW, tube, rx, ry, turn, slotY, ringX, ringY, ringZ, ringTop, hookR, hookLen, hookTop, hookX, hookZ,
    barrelH, eyeTube, eyeH, eyeBottom, eyeW: ribbonW + 0.06 * ws, barY, sewnH, sewnTop,
    top: sewnTop, // lo más alto del herraje: aquí se juntan los dos lados del cordón
    bottom: ringY + ry + tube, // lo más bajo: la anilla por delante de la funda
  }
}
