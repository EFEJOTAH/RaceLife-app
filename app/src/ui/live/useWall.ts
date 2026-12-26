import { useEffect, useState } from 'preact/hooks'
import { liveFromPc, type LiveAnswer } from '../../sync/lan'
import { telemetryAvailable } from '../../telemetry/bridge'
import { subscribeLive } from '../../telemetry/live'
import { wall, type Wall } from '../../telemetry/pitwall'

const ASK_MS = 600, RETRY_MS = 5000

/** La sesión que toca ver: en el PC, la suya; en el iPhone, la que está corriendo el PC, preguntándole un par de veces por segundo. */
export function useWall(): { wall: Wall; problem?: LiveAnswer['problem'] } {
  const [, setTick] = useState(0), [far, setFar] = useState<LiveAnswer>()
  useEffect(() => {
    const tick = () => setTick((n) => n + 1)
    const off = subscribeLive(tick)
    const id = setInterval(tick, 1000) // para darse cuenta de que han dejado de llegar datos
    return () => { off(); clearInterval(id) }
  }, [])
  useEffect(() => {
    if (telemetryAvailable()) return
    let timer = 0, gone = false
    const ask = async () => {
      const a = document.visibilityState === 'visible' ? await liveFromPc() : undefined
      if (gone) return
      if (a) setFar((had) => (a.wall ? a : { wall: had?.wall && { ...had.wall, on: false }, problem: a.problem })) // si el PC se va, se queda lo último
      if (a?.problem !== 'code') timer = window.setTimeout(ask, a?.problem ? RETRY_MS : ASK_MS) // un código malo no se repite: el PC se cerraría en banda
    }
    void ask()
    return () => { gone = true; clearTimeout(timer) }
  }, [])
  return { wall: far?.wall ?? wall(), problem: far?.problem }
}
