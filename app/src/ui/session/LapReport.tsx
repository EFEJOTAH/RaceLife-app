import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { habitSaid, lesson, paceSaid, type Lesson, type Step } from '../../analysis/lesson'
import { habits as findHabits, pace as paceOf, type Habits, type Pace } from '../../analysis/history'
import { carTip, cornerTip, guideOf } from '../../analysis/guide'
import { carClass } from '../../telemetry/carClass'
import type { ComponentChildren } from 'preact'
import { causes, gains, unlike, type Fault, type Row } from '../../analysis/causes'
import { byWeight, cameFrom } from '../../analysis/diagnosis'
import { analyzeLap, headline, type CornerInsight, type CornerMetrics, type PhaseName } from '../../analysis/corners'
import { fmtLapTime } from '../../domain/lapTime'
import type { LapTrace } from '../../domain/types'
import { sampleAt } from '../../analysis/replay'
import { hush, tell, unlockVoice } from '../../telemetry/coach'
import { CategoryGuide } from './CategoryGuide'
import { Hear } from './Hear'
import { Replay } from './Replay'
import { NOISE_MS, secs, tone } from './gap'
import { TrainingPlan } from './TrainingPlan'
import { brakeRefs, brakeRefSaid, type BrakeRef } from '../../analysis/brakeRefs'
import { SRC } from '../../ai/sources'
import { makePlan, planOf } from '../../analysis/training'
import { LapChannels, type Range } from './LapChannels'

const PHASES: Record<PhaseName, string> = { braking: 'Frenada', entry: 'Entrada', apex: 'Vértice', exit: 'Salida' }

/** La curva en la que está el coche; pasada una, la siguiente. */
function focusAt(corners: CornerInsight[], m: number): number {
  let i = 0
  while (i + 1 < corners.length && corners[i + 1].startM <= m + 1) i++
  return corners[i] && m > corners[i].endM + 40 && i + 1 < corners.length ? i + 1 : i
}

/** Los tres sectores (ms) de la vuelta, de la referencia y tus mejores. */
export type Sectors = { mine?: number[]; ref?: number[]; best?: number[] }

/**
 * El análisis de una vuelta: la torre de tiempos con lo que se pierde y dónde, los canales, la ficha de la curva y el mapa.
 * Todo va con el mismo reloj: elegir una curva lleva allí.
 */
export function LapReport({ lap, refLap, against, refName, sameCar, sectors, car, circuit, category, history, times }: { lap: LapTrace; refLap?: LapTrace; /** de quién es la referencia */ against?: string; /** cómo se la nombra dentro de una frase */ refName?: string; sameCar?: boolean; sectors?: Sectors; car: string; circuit: string; category?: string; /** todas tus vueltas guardadas, para ver qué repites */ history: LapTrace[]; /** los tiempos de la sesión de esta vuelta */ times: number[] }) {
  const p = lap.profile
  const pedals = refLap?.rival?.pedals ?? true // de algunos rivales el juego no da los pedales: no se enseñan los calculados
  // sin referencia se compara consigo misma: salen las curvas y tus datos, sin diferencias
  const corners = useMemo(() => analyzeLap(p, (refLap ?? lap).profile).corners, [lap, refLap])
  const why = useMemo(() => new Map((refLap ? causes(p, refLap.profile, { name: refName, sameCar, pedals }) : []).map((r) => [r.insight.n, r])), [lap, refLap, refName, sameCar, pedals])
  const refs = useMemo(() => brakeRefs(circuit, p), [lap, circuit])
  const habits = useMemo(() => findHabits(history), [history])
  const pace = useMemo(() => paceOf(times), [times.join()])
  const msAt = (m: number) => p.t[Math.max(0, Math.min(p.t.length - 1, Math.round(m / p.step)))] ?? 0
  // con referencia se abre por donde más se pierde; sin ella, la vuelta entera
  const worst = [...corners].sort((a, b) => b.lossMs - a.lossMs)[0]
  const lossy = !!refLap && !!worst && worst.lossMs > NOISE_MS
  const [ms, setMs] = useState(() => (lossy ? msAt(worst.startM) : 0))
  const [range, setRange] = useState<Range>(lossy ? 'corner' : 'lap')
  const at = sampleAt(p, ms)
  const focus = focusAt(corners, at * p.step)
  const corner = corners[focus] as CornerInsight | undefined
  const box = useRef<HTMLDivElement>(null)
  /** Desde la lista, además se baja hasta la explicación si no se ve. */
  const explain = (c: CornerInsight) => {
    goTo(c)
    requestAnimationFrame(() => box.current?.querySelector('.cd')?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }))
  }
  const goTo = (c: CornerInsight) => {
    setMs(msAt(c.startM))
    setRange('corner')
  }
  return (
    <div class="an" ref={box}>
      <Wall lap={lap} refLap={refLap} against={against} sectors={sectors} corners={corners} why={why} focus={focus} goTo={explain} habits={habits} pace={pace} car={`${car} ${category ?? ''}`}>
        {refLap && <Spoken lap={lap} refLap={refLap} make={() => lesson({ gapMs: lap.ms - refLap.ms, rows: [...why.values()], unlike: unlike(lap.cond, refLap.cond), habits, pace, car: carTip(car, carClass(car, category)) } satisfies Lesson)} onCorner={(n) => { const c = corners.find((k) => k.n === n); if (c) goTo(c) }} />}
      </Wall>
      {corner && <Detail corner={corner} braking={refs.get(corner.n)} row={why.get(corner.n)} compared={!!refLap} pedals={pedals} prev={corners[focus - 1]} next={corners[focus + 1]} goTo={goTo} />}
      <LapChannels lap={p} refLap={refLap?.profile} pedals={pedals} at={at} range={range} setRange={setRange} corner={corner} corners={corners} onSeek={setMs} />
      <Replay lap={lap} refLap={refLap} ms={ms} setMs={setMs} />
    </div>
  )
}

/** Tiempo de sector con los colores de cronometraje: morado el mejor tuyo, verde mejor que la referencia, amarillo peor. */
function SectorRows({ mine, ref, best }: Sectors) {
  if (mine?.length !== 3) return null
  return (
    <ul class="tw-sectors">
      {mine.map((v, i) => {
        const other = ref?.[i]
        const kind = best && v <= best[i] ? 'best' : other === undefined ? '' : v < other ? 'faster' : v > other ? 'slower' : ''
        return (
          <li key={i} class={kind}>
            <i>S{i + 1}</i>
            <b>{fmtLapTime(v).replace(/^0:/, '')}</b>
            {other !== undefined && <em>{secs(v - other)}</em>}
          </li>
        )
      })}
    </ul>
  )
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const COND = [['fuel', 'Gasolina', ' L'], ['wear', 'Goma', ' %'], ['tyre', 'Compuesto', ''], ['road', 'Pista', '°'], ['air', 'Aire', '°']] as const

/** Con qué se hizo cada vuelta: sin saberlo no se sabe si la diferencia es tuya o del coche. */
function Conditions({ a, b }: { a: LapTrace['cond']; b?: LapTrace['cond'] }) {
  const seen = COND.filter(([k]) => a?.[k] !== undefined || b?.[k] !== undefined)
  if (!seen.length) return null
  const value = (c: LapTrace['cond'], k: (typeof COND)[number][0], unit: string) => { const v = c?.[k]; return v === undefined ? '—' : typeof v === 'number' ? `${Math.round(v)}${unit}` : v }
  const note = unlike(a, b)
  return (
    <div class="tw-cond">
      <dl>{seen.map(([k, label, unit]) => <div key={k}><dt>{label}</dt><dd>{value(a, k, unit)}{b && <small>{value(b, k, unit)}</small>}</dd></div>)}</dl>
      {note.length > 0 && <p>Tenlo en cuenta al comparar: {note.join(', ')}.</p>}
    </div>
  )
}

/** El instructor: cuenta la vuelta en voz alta y va enseñando la curva de la que habla. */
function Spoken({ lap, refLap, make, onCorner }: { lap: LapTrace; refLap: LapTrace; make: () => Step[]; onCorner: (n: number) => void }) {
  const [talking, setTalking] = useState(false)
  const [told, setTold] = useState<{ steps: Step[]; at: number }>()
  const run = useRef(0) // cambia al pararlo: lo que estaba en camino ya no suena
  const stop = () => { run.current++; hush(); setTalking(false) }
  // al cambiar de vuelta o de referencia, lo dicho ya no vale
  useEffect(() => { setTold(undefined); setTalking(false); return () => { if (run.current) stop() } }, [lap, refLap])
  const talk = (steps: Step[], i: number, mine: number) => {
    if (mine !== run.current) return
    const step = steps[i]
    if (!step) { setTalking(false); return }
    setTold({ steps, at: i }); setTalking(true)
    if (step.n) onCorner(step.n)
    tell(step.text, () => talk(steps, i + 1, mine), () => { if (mine === run.current) setTalking(false) })
  }
  const start = () => { unlockVoice(); talk(told?.steps ?? make(), 0, ++run.current) }
  return (
    <div class={`tw-voice ${talking ? 'talking' : 'idle'}`}>
      <button type="button" onClick={() => (talking ? stop() : start())}>
        <span class="tw-wave" aria-hidden="true"><i /><i /><i /><i /></span>
        {talking ? 'Parar' : told ? 'Volver a escucharlo' : 'Explícame cómo mejorar'}
      </button>
      {told && talking && <p class="tw-said" key={told.at}>{told.steps[told.at].text}</p>}
      {told && !talking && <details><summary>Leer la explicación</summary><ol>{told.steps.map((s, i) => <li key={i}>{s.text}</li>)}</ol></details>}
    </div>
  )
}

/** Lo que se sabe de ti por tus otras vueltas: lo regular que eres y los errores que repites. */
function You({ habits, pace }: { habits: Habits; pace?: Pace }) {
  if (!habits.list.length && !pace) return null
  return (
    <div class="tw-you">
      <h2>Tu forma de conducir</h2>
      <Hear label="tu forma de conducir" text={[...(pace ? [paceSaid(pace)] : []), ...(habits.list.length ? [habitSaid(habits)] : [])]} />
      {pace && <p>{paceSaid(pace)}</p>}
      {habits.list.length > 0 && (
        <>
          <p class="muted">Lo que repites en tus últimas {habits.of} vueltas:</p>
          <ul>{habits.list.map((h) => <li key={h.type}><b>{cap(h.type)}</b><span>{h.laps} de {habits.of} vueltas{h.circuits > 1 && `, en ${h.circuits} circuitos`}</span><em>{secs(h.lossMs)}</em></li>)}</ul>
        </>
      )}
    </div>
  )
}

type Zone = { n: number; straight: boolean; ms: number; text: string }

/** Las curvas y las rectas donde se va el tiempo, de más a menos, con su causa principal. */
function zones(corners: CornerInsight[], why: Map<number, Row>): Zone[] {
  return corners.flatMap((c): Zone[] => {
    const row = why.get(c.n), fault = row && byWeight(row)[0]
    const out: Zone[] = [{ n: c.n, straight: false, ms: c.lossMs, text: fault ? cap(fault.type) : headline(c) }]
    if (row?.straight?.fault) out.push({ n: c.n, straight: true, ms: row.straight.lossMs, text: `En la recta: ${row.straight.fault.type}` })
    return out
  }).filter((z) => z.ms > NOISE_MS).sort((a, b) => b.ms - a.ms).slice(0, 5)
}

/** La torre de tiempos: tu vuelta, tus sectores y las curvas y rectas donde está el tiempo. */
function Wall({ lap, refLap, against, sectors, corners, why, focus, goTo, habits, pace, car, children }: { children?: ComponentChildren; car: string; habits: Habits; pace?: Pace; lap: LapTrace; refLap?: LapTrace; against?: string; sectors?: Sectors; corners: CornerInsight[]; why: Map<number, Row>; focus: number; goTo: (c: CornerInsight) => void }) {
  const total = refLap ? lap.ms - refLap.ms : 0
  const worst = useMemo(() => (refLap ? zones(corners, why) : []), [corners, why, refLap])
  return (
    <div class="panel tw">
      <div class="tw-time">
        <b class="tw-lap">{fmtLapTime(lap.ms)}</b>
        {refLap && <b class={`tw-gap ${tone(total)}`}>{secs(total)}</b>}
        <p>{refLap ? <>Frente a <b>{fmtLapTime(refLap.ms)}</b>, {against}</> : 'Sin vuelta de referencia'}</p>
        {children}
      </div>
      <SectorRows {...sectors} />
      <div class="tw-worst">
        <h2>Dónde ganar tiempo</h2>
        {worst.map((z) => (
          <button type="button" key={`${z.n}${z.straight}`} aria-current={corners[focus]?.n === z.n} onClick={() => goTo(corners.find((c) => c.n === z.n)!)}>
            <i aria-label={`${z.straight ? 'Después de la curva' : 'Curva'} ${z.n}`}>{z.n}</i>
            <span>{z.text}</span>
            <em>{secs(z.ms)}</em>
          </button>
        ))}
        {worst.length === 0 && <p class="muted">{refLap ? 'Vas igual o mejor que la referencia en todas las curvas.' : 'Da otra vuelta en este circuito (se guarda sola) o elige una en «Comparar con»: te diré en qué curvas ganar tiempo.'}</p>}
      </div>
      <You habits={habits} pace={pace} />
      <CategoryGuide car={car} />
      <Conditions a={lap.cond} b={refLap?.cond} />
      {(worst.length > 0 || planOf(lap.circuitId, lap.vehicleId)) && (
        <TrainingPlan circuitId={lap.circuitId} vehicleId={lap.vehicleId} make={() => refLap && makePlan(lap.profile, refLap.profile, [...why.values()], Date.now())} onCorner={(n) => { const c = corners.find((k) => k.n === n); if (c) goTo(c) }} />
      )}
    </div>
  )
}

/** Los datos de una curva que se comparan. `better` dice hacia dónde es bueno el cambio (0: depende). */
const METRICS: { key: keyof CornerMetrics; label: string; unit: string; scale?: number; better: 1 | 0 }[] = [
  { key: 'brakeStartM', label: 'Frenas antes del vértice', unit: 'm', better: 0 },
  { key: 'brakePeak', label: 'Freno máximo', unit: '%', scale: 100, better: 0 },
  { key: 'entrySpeed', label: 'Velocidad de entrada', unit: 'km/h', better: 1 },
  { key: 'apexSpeed', label: 'Velocidad de vértice', unit: 'km/h', better: 1 },
  { key: 'exitSpeed', label: 'Velocidad de salida', unit: 'km/h', better: 1 },
]
const signed = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0')

function Arrow({ d }: { d: string }) {
  return <svg class="rp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={d} /></svg>
}

/** Un error, contado entero: qué ha pasado, por qué cuesta y cómo se arregla. */
function Why({ fault: f, root, where, ms }: { fault: Fault; /** el error del que suele venir */ root?: Fault; where: string; ms: number }) {
  const guide = guideOf(f.type)
  return (
    <article class="cd-fault">
      <h3>{cap(f.type)}</h3>
      <p class={tone(ms)}>{where}{ms > NOISE_MS && <b> {secs(ms)}</b>}</p>
      <dl>
        <dt>Qué pasa</dt><dd>{cap(f.said)}.</dd>
        <dt>Por qué</dt><dd>{cap(f.why)}.</dd>
        <dt>Cómo mejorarlo</dt><dd>{cap(f.fix)}.</dd>
      </dl>
      <Hear label={f.type} text={[`${cap(f.type)}. ${cap(f.said)}.`, `¿Por qué? ${cap(f.why)}.`, `Para mejorarlo: ${f.fix}.`, ...(root ? [`Suele venir de ${root.type}: corrige eso primero.`] : []), ...(guide ? [`Para entrenarlo: ${guide.drill}`, guide.feel] : [])]} />
      {root && <p class="cd-root">Suele venir de «{root.type}»: corrige eso primero.</p>}
      {guide && (
        <details>
          <summary>Cómo entrenarlo</summary>
          <dl>
            <dt>Ejercicio</dt><dd>{guide.drill}</dd>
            <dt>Cómo se ve en la gráfica</dt><dd>{guide.see}</dd>
            <dt>Qué notarás</dt><dd>{guide.feel}</dd>
          </dl>
        </details>
      )}
    </article>
  )
}

/** Lo que cuentan los datos de una curva y de la recta que la sigue. */
function Explain({ c, row, tip }: { c: CornerInsight; row?: Row; tip: string }) {
  // un error solo se cuenta si ahí se pierde algo: en la curva entera o, al menos, en su fase
  const faults = row ? byWeight(row).filter((f) => c.lossMs > NOISE_MS || (f.phase !== 'straight' && c.phases[f.phase] > NOISE_MS)) : []
  const s = row?.straight
  return (
    <section class="cd-why">
      <div class="cd-tip"><p class="muted">{tip}</p><Hear label="cómo se toma esta curva" text={tip} /></div>
      {c.lossMs < -NOISE_MS && gains(c) && <p class="cd-good">Aquí ganas {secs(c.lossMs).slice(1)}: {gains(c)}. Repítelo igual.</p>}
      {faults.map((f) => <Why key={f.type} fault={f} root={cameFrom(faults, f)} where={f.phase === 'straight' ? 'Recta' : PHASES[f.phase]} ms={f.phase === 'straight' ? 0 : c.ref ? c.phases[f.phase] : c.lossMs} />)}
      {s?.fault && <Why fault={s.fault} where="En la recta" ms={s.lossMs} />}
      {!faults.length && !s?.fault && c.lossMs >= -NOISE_MS && <p class="muted">{c.lossMs > NOISE_MS ? 'Pierdes un poco repartido por toda la curva, sin un fallo claro.' : 'Vas igual que la referencia: aquí no hay tiempo que ganar.'}</p>}
    </section>
  )
}

/** La ficha de la curva: en qué fase se va el tiempo, por qué, y tus datos frente a la referencia. */
function Detail({ corner: c, braking, row, compared, pedals, prev, next, goTo }: { corner: CornerInsight; braking?: BrakeRef; row?: Row; compared: boolean; pedals: boolean; prev?: CornerInsight; next?: CornerInsight; goTo: (c: CornerInsight) => void }) {
  const most = Math.max(60, ...Object.values(c.phases).map(Math.abs))
  return (
    <div class="panel cd">
      <header class="cd-head">
        <button type="button" aria-label="Curva anterior" disabled={!prev} onClick={() => prev && goTo(prev)}><Arrow d="M15 5l-7 7 7 7" /></button>
        <h2>Curva {c.n}</h2>
        <button type="button" aria-label="Curva siguiente" disabled={!next} onClick={() => next && goTo(next)}><Arrow d="M9 5l7 7-7 7" /></button>
        {compared && <b class={tone(c.lossMs)}>{secs(c.lossMs)}</b>}
      </header>
      {compared && (
        <ul class="cd-phases">
          {(Object.keys(PHASES) as PhaseName[]).map((k) => (
            <li key={k} class={tone(c.phases[k])}>
              <span>{PHASES[k]}</span>
              <b>{secs(c.phases[k])}</b>
              <i><u style={{ width: `${(Math.abs(c.phases[k]) / most) * 50}%`, [c.phases[k] >= 0 ? 'left' : 'right']: '50%' }} /></i>
            </li>
          ))}
        </ul>
      )}
      <table class="cd-data">
        {compared && <thead><tr><td /><th scope="col">Tú</th><th scope="col">Ref.</th><th scope="col">Dif.</th></tr></thead>}
        <tbody>
          {METRICS.map((m) => {
            const known = c.ref && (pedals || m.key !== 'brakePeak')
            // el punto de frenada, como distancia hasta el mismo vértice en las dos vueltas: el metro de la vuelta no se ve en pista
            const value = (x: CornerMetrics) => Math.round(m.key === 'brakeStartM' ? (c.ref ?? c.lap).apexM - x.brakeStartM : x[m.key] * (m.scale ?? 1))
            const mine = value(c.lap), theirs = known ? value(c.ref!) : undefined
            const diff = theirs === undefined ? undefined : mine - theirs
            const kind = !m.better || !diff || Math.abs(diff) < 3 ? '' : diff > 0 ? 'gain' : 'lose'
            return (
              <tr key={m.key}>
                <th scope="row">{m.label} <small>{m.unit}</small></th>
                <td>{mine}</td>
                {compared && <td>{theirs ?? '—'}</td>}
                {compared && <td class={kind}>{diff === undefined ? '—' : signed(diff)}</td>}
              </tr>
            )
          })}
        </tbody>
      </table>
      {braking && (
        <section class="cd-brake">
          <h3>Dónde frena la gente</h3>
          <p><b>{braking.name}</b>: {braking.brake}. Es para {braking.car}: empieza ahí y ajústala a tu coche.</p>
          <Hear label="dónde frena la gente" text={brakeRefSaid(braking)} />
          <small>Fuente: <a href={SRC[braking.src].url} target="_blank" rel="noreferrer">{SRC[braking.src].name}</a></small>
        </section>
      )}
      {compared && <Explain c={c} row={row} tip={cornerTip(c.ref?.apexSpeed ?? c.lap.apexSpeed, next ? next.startM - c.endM : 0)} />}
    </div>
  )
}

