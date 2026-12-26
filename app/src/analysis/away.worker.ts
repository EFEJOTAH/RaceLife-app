// Las cuentas largas del mapa, fuera del hilo de la pantalla: mientras se hacen, la app se sigue moviendo. Lo maneja away.ts.
import { bestLine, fitTo } from './georef'
import { bestNudge, maskOf } from './satFit'
import { traceFromRoads } from './trackFit'

const jobs = {
  bestLine,
  /** El trazado sacado del asfalto, si la vuelta de verdad pasa por él. */
  lineFromRoads(...[lap, roads]: Parameters<typeof traceFromRoads>) {
    const line = traceFromRoads(lap, roads)
    return line && fitTo(lap, line) ? line : undefined
  },
  nudge: (points: [number, number][], centre: [number, number], photo: Parameters<typeof maskOf>[0]) => bestNudge(points, centre, maskOf(photo)),
}
export type Jobs = typeof jobs

addEventListener('message', ({ data: { name, args } }: MessageEvent<{ name: keyof Jobs; args: never[] }>) => {
  try {
    postMessage({ value: (jobs[name] as (...a: never[]) => unknown)(...args) })
  } catch (e) {
    postMessage({ error: e instanceof Error ? e.message : String(e) })
  }
})
