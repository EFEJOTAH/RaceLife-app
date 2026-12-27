// El plan de entreno dentro de la torre: qué practicar en la próxima tanda y, según ruedas, qué has conseguido ya.
import { useState } from 'preact/hooks'
import { goalState, planOf, savePlan, type GoalState, type Plan } from '../../analysis/training'
import { fmtSec } from '../../lib/format'
import { Hear } from './Hear'

const SAY: Record<GoalState, string> = { waiting: 'Pendiente', trying: 'Aún no', once: 'Una vez: repítelo', done: 'Conseguido' }
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

/** `make`: el plan que saldría de la vuelta que se está mirando; falta si no hay nada que ganar. */
export function TrainingPlan({ circuitId, vehicleId, make, onCorner }: { circuitId: string; vehicleId: string; make: () => Plan | undefined; onCorner: (n: number) => void }) {
  const [, again] = useState(0), [none, setNone] = useState(false)
  const plan = planOf(circuitId, vehicleId)
  const put = (p: Plan | null) => { savePlan(circuitId, vehicleId, p); again((n) => n + 1) }
  const start = () => { const p = make(); setNone(!p); if (p) put(p) }
  if (!plan) {
    return (
      <div class="tp">
        <button type="button" onClick={start}>Hacer un plan de entreno</button>
        <p class="muted">{none ? 'En esta vuelta no hay ningún fallo claro que entrenar. Prueba con otra o compárala con una más rápida.' : 'Hasta tres objetivos para tu próxima tanda, que se comprueban solos.'}</p>
      </div>
    )
  }
  const states = plan.goals.map((_, i) => goalState(plan, i)), done = states.filter((s) => s.state === 'done').length, n = plan.laps.length
  return (
    <section class="tp" aria-label="Plan de entreno">
      <h2>Tu plan de entreno</h2>
      <p class="muted" role="status">{!n ? 'Sal a rodar: cada vuelta completa que des con este coche aquí cuenta.' : `${done === plan.goals.length ? 'Plan completado' : `${done} de ${plan.goals.length} conseguidos`} en ${n === 1 ? '1 vuelta' : `${n} vueltas`}.`}</p>
      <Hear label="tu plan de entreno" text={plan.goals.map((g) => `${g.straight ? `En la recta que sigue a la curva ${g.n}` : `Curva ${g.n}`}: ${g.type}. ${cap(g.fix)}.`)} />
      <ol>
        {plan.goals.map((g, i) => {
          const { state, gotMs } = states[i]
          return (
            <li key={`${g.n}${g.straight}`} class={state}>
              <button type="button" onClick={() => onCorner(g.n)} title="Ver esta curva"><i>{g.n}</i><b>{g.straight ? 'En la recta: ' : ''}{g.straight ? g.type : cap(g.type)}</b></button>
              <p>{cap(g.fix)}.</p>
              <span class="tp-bar" role="img" aria-label={`Recuperado ${fmtSec(gotMs)} de ${fmtSec(g.lossMs)} segundos`}><u style={{ transform: `scaleX(${Math.min(1, gotMs / g.lossMs)})` }} /></span>
              <small><b>{SAY[state]}</b><span>{state === 'waiting' ? `Vale ${fmtSec(g.lossMs)} s` : `${fmtSec(gotMs)} de ${fmtSec(g.lossMs)} s`}</span></small>
            </li>
          )
        })}
      </ol>
      <div class="actions">
        <button type="button" onClick={start}>Rehacer con esta vuelta</button>
        <button type="button" onClick={() => put(null)}>Quitar</button>
      </div>
      {none && <p class="muted">En esta vuelta no hay ningún fallo claro: sigue el plan que tenías.</p>}
    </section>
  )
}
