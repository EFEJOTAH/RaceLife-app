import { useState } from 'preact/hooks'
import { readRecord, writeLocal } from '../../lib/store'
import type { Field } from '../../telemetry/hid'
import { GearPrograms, LiveWheel, MozaForce, MozaGear, useGear } from './moza'
import { hidAvailable, usePads, type Pad, type PedalRole } from './usePads'

const ROLES = { '': 'Sin asignar', wheel: 'Volante', gas: 'Acelerador', brake: 'Freno', clutch: 'Embrague', hand: 'Freno de mano' }
type Role = keyof typeof ROLES
const PEDALS: PedalRole[] = ['clutch', 'brake', 'gas', 'hand']
const DEFAULT_ROLE: Record<string, Role> = { X: 'wheel', Dirección: 'wheel', Acelerador: 'gas', Freno: 'brake', Embrague: 'clutch' }
const HAT = ['arriba', 'arriba derecha', 'derecha', 'abajo derecha', 'abajo', 'abajo izquierda', 'izquierda', 'arriba izquierda']
const ROLES_KEY = 'racelife-hid-roles'
const FLIP_KEY = 'racelife-hid-flip'
const LOCK_DEG = 270 // lo que gira el dibujo a cada lado con el volante a tope

const axesOf = (pad: Pad) => pad.fields.filter((f) => f.kind === 'axis')
const buttonsOf = (pad: Pad) => [...new Map(pad.fields.filter((f) => f.kind === 'button').map((f) => [f.id, f])).values()].sort((a, b) => +a.id - +b.id)
const isDown = (pad: Pad) => buttonsOf(pad).filter((f) => pad.values.get(f)).map((f) => f.id)
const axisKey = (pad: Pad, f: Field) => `${pad.key}|${f.id}`

/** Qué es ese eje: lo que hayas elegido o, si no, lo que suele ser. */
function roleOf(pad: Pad, f: Field, roles: Record<string, Role>): Role {
  const saved = roles[axisKey(pad, f)]
  // unos pedales nunca son el volante, aunque su primer eje sea el X
  if (pad.pedalSet) return saved !== undefined && saved !== 'wheel' ? saved : pad.pedalSet.roles[f.id] ?? ''
  // sin botones no es un volante: unos pedales sueltos también usan el eje X
  return saved ?? (f.id === 'X' && !buttonsOf(pad).length ? '' : DEFAULT_ROLE[f.id]) ?? ''
}

/** Barra de pedal: el número (0–100) y cuánto pisas. */
function Pedal({ kind, value }: { kind: PedalRole; value: number }) {
  const n = Math.round(value * 100)
  return (
    <div class={`px-pedal ${kind}`} style={{ '--v': `${n}%` }}>
      <span>{ROLES[kind]}</span>
      <div role="meter" aria-label={ROLES[kind]} aria-valuemin={0} aria-valuemax={100} aria-valuenow={n}><i /></div>
      <b>{n}</b>
    </div>
  )
}

/** Los botones de un aparato: el que pulsas ahora y cuáles has probado ya. */
function Buttons({ pad, onReset }: { pad: Pad; onReset: () => void }) {
  const buttons = buttonsOf(pad)
  const down = isDown(pad)
  return (
    <div class="panel px-buttons">
      <header>
        <h2>Botones</h2>
        <button type="button" onClick={onReset}>Reiniciar prueba</button>
      </header>
      <dl aria-live="polite">
        <div><dt>Pulsando</dt><dd class="now">{down.length ? down.join(' + ') : '—'}</dd></div>
        <div><dt>Último</dt><dd>{pad.last ?? '—'}</dd></div>
        <div><dt>Probados</dt><dd>{pad.tested.size} de {buttons.length}</dd></div>
        {pad.fields.filter((f) => f.kind === 'hat').map((f) => <div key={f.bit}><dt>Cruceta</dt><dd>{HAT[pad.values.get(f) ?? -1] ?? 'suelta'}</dd></div>)}
      </dl>
      <ol>
        {buttons.map((f) => <li key={f.id} class={pad.values.get(f) ? 'down' : pad.tested.has(f.id) ? 'done' : ''}>{f.id}</li>)}
      </ol>
    </div>
  )
}

/** Periféricos: tu volante y tus pedales moviéndose contigo, y lo que saben de ellos sus programas. Es de Virtual (ver `sectionInMode`). */
export function Peripherals() {
  const { pads = [], searching, find, reset } = usePads()
  const { moza, programs } = useGear()
  const [roles, setRoles] = useState(() => readRecord<Role>(ROLES_KEY))
  const [flips, setFlips] = useState(() => readRecord<boolean>(FLIP_KEY))
  const save = <T,>(key: string, set: (v: Record<string, T>) => void, all: Record<string, T>, axis: string, value: T) => {
    const next = { ...all, [axis]: value }
    set(next)
    writeLocal(key, next)
  }
  const valueOf = (pad: Pad, f: Field, rest: number) => {
    const v = pad.values.get(f)
    return v === undefined ? rest : flips[axisKey(pad, f)] ? 1 - v : v
  }

  const axes = pads.flatMap((pad) => axesOf(pad).map((f) => ({ pad, f, role: roleOf(pad, f, roles) })))
  const wheel = axes.find((a) => a.role === 'wheel')
  const wheelPad = wheel?.pad ?? pads.find((p) => buttonsOf(p).length)
  const isMoza = !wheelPad || wheelPad.brand === 'MOZA' // sin nada enchufado se enseña el último aro que conoce Pit House
  const rim = isMoza ? moza?.rims[0] : undefined
  const base = isMoza ? moza?.base : undefined
  const steer = wheel ? valueOf(wheel.pad, wheel.f, 0.5) * 2 - 1 : 0
  const turn = steer * (base?.degrees ? base.degrees / 2 : LOCK_DEG)
  const amount = base?.degrees ? `${Math.round(Math.abs(turn))}°` : `${Math.round(Math.abs(steer) * 100)} %`
  const pedals = axes.filter((a) => PEDALS.includes(a.role as PedalRole))
  const pedalPad = pedals[0]?.pad
  const quiet = pads.length > 0 && pads.every((p) => p.values.size === 0)

  return (
    <section class="px">
      <header class="bar">
        <h1>Periféricos</h1>
        {hidAvailable() && <button type="button" onClick={find}>Buscar periféricos</button>}
      </header>

      <div class="px-grid">
        <div class="panel px-rig">
          <header>
            <div>
              <h2>{rim?.name ?? wheelPad?.name ?? 'Tu volante'}</h2>
              {base?.name && <p>Base {base.name}{base.degrees !== undefined && `, ${base.degrees}° de giro`}</p>}
            </div>
            {wheel && <p class="px-turn">{/^0[°\s]/.test(amount) ? 'Recto' : <><b>{amount}</b> {steer < 0 ? 'izquierda' : 'derecha'}</>}</p>}
          </header>
          <LiveWheel rim={rim} turn={turn} down={new Set(wheelPad ? isDown(wheelPad) : [])} tested={wheelPad?.tested ?? new Set()} />
          {pads.length > 0 ? (
            <div class="px-pedals">
              {pedalPad && pedalPad !== wheelPad && <h3>{pedalPad.name}</h3>}
              {PEDALS.map((kind) => {
                // siempre las tres barras; el freno de mano solo si lo hay
                const a = pedals.find((p) => p.role === kind)
                return (a || kind !== 'hand') && <Pedal key={kind} kind={kind} value={a ? valueOf(a.pad, a.f, 0) : 0} />
              })}
            </div>
          ) : (
            <p class="px-none">
              {!hidAvailable() ? 'El volante y los pedales se ven moverse en la app de Windows.' : searching ? 'Buscando volante y pedales…' : 'No hay volante, pedales ni mando conectados. Enchufa el tuyo y pulsa «Buscar periféricos».'}
            </p>
          )}
          {quiet && <p class="px-none">Mueve el volante, pisa un pedal o pulsa un botón para empezar.</p>}
        </div>

        <div class="px-col">
          {pads.filter((p) => buttonsOf(p).length).map((pad) => <Buttons key={pad.key} pad={pad} onReset={() => reset(pad)} />)}
          {axes.length > 0 && (
            <div class="panel px-axes">
              <h2>Ejes</h2>
              <ul>
                {axes.map(({ pad, f, role }) => {
                  const key = axisKey(pad, f)
                  const v = pad.values.has(f) ? Math.round(valueOf(pad, f, 0) * 100) : undefined
                  return (
                    <li key={key}>
                      <span><b>{f.id}</b><small>{pad.name}</small></span>
                      <i><u style={{ width: `${v ?? 0}%` }} /></i>
                      <em>{v === undefined ? '—' : `${v} %`}</em>
                      <select aria-label={`Qué es el eje ${f.id} de ${pad.name}`} value={role} onChange={(e) => save(ROLES_KEY, setRoles, roles, key, e.currentTarget.value as Role)}>
                        {Object.entries(ROLES).map(([value, label]) => <option value={value}>{label}</option>)}
                      </select>
                      <label><input type="checkbox" checked={!!flips[key]} onChange={(e) => save(FLIP_KEY, setFlips, flips, key, e.currentTarget.checked)} /> Al revés</label>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </div>
        <div class="px-col">
          {moza && <MozaGear moza={moza} />}
          {base && <MozaForce base={base} />}
          <GearPrograms programs={programs} moza={moza} />
        </div>
      </div>
    </section>
  )
}
