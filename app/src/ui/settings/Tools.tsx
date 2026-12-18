// Herramientas: pinta la que se haya elegido en el menú (#/herramientas/tramos).
import { Telemetry } from '../session/Telemetry'
import { Mods } from './Mods'
import { getMode } from '../shared/mode'
import { useTools } from '../shared/nav'
import { Tramos } from '../circuits/Tramos'
import { FuelCalc } from './FuelCalc'





const VIEWS = { mods: Mods, telemetria: Telemetry, combustible: FuelCalc, tramos: Tramos }

export function Tools() {
  const { current } = useTools(getMode())
  const Tool = VIEWS[current]
  return <Tool key={current} />
}
