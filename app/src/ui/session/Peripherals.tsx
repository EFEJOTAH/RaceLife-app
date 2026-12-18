import { useEffect, useRef, useState } from 'preact/hooks'
import { isController, layout, readReport, type Field, type HidCollection } from '../../telemetry/hid'

/** Lo que usamos de WebHID (TypeScript no lo trae). */
interface HidDevice {
  vendorId: number
  productId: number
  productName: string
  opened: boolean
  collections: HidCollection[]
  open(): Promise<void>
  close(): Promise<void>
  addEventListener(type: 'inputreport', cb: (e: { reportId: number; data: DataView }) => void): void
  removeEventListener(type: 'inputreport', cb: (e: { reportId: number; data: DataView }) => void): void
}
interface Hid {
  getDevices(): Promise<HidDevice[]>
  requestDevice(o: { filters: { usagePage: number; usage?: number }[] }): Promise<HidDevice[]>
  addEventListener(type: 'connect' | 'disconnect', cb: () => void): void
  removeEventListener(type: 'connect' | 'disconnect', cb: () => void): void
}
const hid = (): Hid | undefined => (navigator as { hid?: Hid }).hid

/** Lo que el programa de MOZA (Pit House) sabe del equipo; lo lee la app de Windows (desktop/moza.cjs). */
interface MozaInfo {
  rim?: { code: string; name: string; photo?: string; map?: string }
  gear: { kind: string; name: string; photo?: string; preset: string }[]
  degrees?: number
  ffb?: number
  torque?: number
}
const mozaApi = () => (window as { petrolMoza?: { read(): Promise<MozaInfo | null> } }).petrolMoza

// Dónde cae cada botón en el mapa oficial (1843 × 1440): punto sobre el aro y los números que salen de él.
// shortcut: solo los dos aros de casa (CS V2 y TSW); en otro aro se ve el mapa sin encenderse.
type Spot = [dotX: number, dotY: number, labels: [id: number, x: number, y: number][]]
const cross = (x: number, y: number, [mid, up, right, down, left]: number[]): [number, number, number][] => [
  ...(mid ? [[mid, x, y] as [number, number, number]] : []),
  [up, x, y - 97], [right, x + 98, y], [down, x, y + 98], [left, x - 97, y],
]
const RIM_SPOTS: Record<string, Spot[]> = {
  w01: [
    [659, 463, [[19, 175, 224]]], [603, 544, [[20, 175, 357]]], [470, 571, [[13, 175, 489]]], [685, 538, cross(175, 719, [1, 5, 6, 7, 8])],
    [476, 873, [[15, 175, 950]]], [694, 845, [[24, 175, 1082], [45, 78, 1082], [46, 273, 1082]]], [636, 941, [[22, 175, 1215]]],
    [1183, 463, [[32, 1667, 224]]], [1239, 545, [[33, 1667, 357]]], [1376, 578, [[14, 1667, 489]]], [1157, 538, cross(1667, 719, [2, 9, 10, 11, 12])],
    [1369, 871, [[16, 1667, 950]]], [1150, 844, [[37, 1667, 1082], [47, 1569, 1082], [48, 1764, 1082]]], [1206, 940, [[35, 1667, 1215]]],
  ],
  w10: [
    [665, 596, [[22, 175, 129]]], [666, 643, [[23, 175, 236]]], [553, 635, [[46, 175, 366], [45, 175, 452]]], [482, 639, [[19, 175, 581]]],
    [481, 677, [[20, 175, 688]]], [478, 716, [[21, 175, 795]]], [590, 710, cross(175, 999, [0, 5, 6, 7, 8])], [677, 687, [[24, 175, 1203]]], [685, 730, [[25, 175, 1310]]],
    [1177, 596, [[35, 1667, 129]]], [1176, 643, [[36, 1667, 236]]], [1290, 635, [[48, 1667, 366], [47, 1667, 452]]], [1360, 639, [[32, 1667, 581]]],
    [1362, 677, [[33, 1667, 688]]], [1365, 716, [[34, 1667, 795]]], [1252, 710, cross(1667, 999, [0, 9, 10, 11, 12])], [1166, 687, [[37, 1667, 1203]]], [1157, 730, [[38, 1667, 1310]]],
  ],
}

/** La foto del aro con el mapa de botones de MOZA: se enciende el que pulsas y quedan marcados los probados. */
function RimMap({ rim, down, tested }: { rim: NonNullable<MozaInfo['rim']>; down: Set<string>; tested: Set<string> }) {
  return (
    <svg class="periph-map" viewBox="0 0 1843 1440" role="img" aria-label={`Botones de ${rim.name}`}>
      <image href={rim.photo} x="201.5" y="0" width="1440" height="1440" />
      <image href={rim.map} width="1843" height="1440" />
      {RIM_SPOTS[rim.code]?.map(([dotX, dotY, labels]) => (
        <g key={`${dotX}-${dotY}`}>
          {labels.some(([id]) => down.has(String(id))) && <circle class="spot" cx={dotX} cy={dotY + 22} r="52" />}
          {labels.filter(([id]) => down.has(String(id)) || tested.has(String(id))).map(([id, x, y]) => (
            <g key={id} class={down.has(String(id)) ? 'on' : 'done'}>
              <circle cx={x} cy={y} r="36" />
              <text x={x} y={y}>{id}</text>
            </g>
          ))}
        </g>
      ))}
    </svg>
  )
}

/** Base y aro de MOZA con sus fotos y ajustes, y los pedales conectados. */
function MozaGear({ moza, pedals }: { moza: MozaInfo; pedals?: string }) {
  // shortcut: los pedales de casa no son MOZA y Pit House recuerda unos que no están; quitar el filtro si algún día lo son
  const items = [
    ...(moza.rim ? [{ kind: 'Aro', name: moza.rim.name, photo: moza.rim.photo, note: '' }] : []),
    ...moza.gear.filter((g) => g.kind !== 'Pedales').map((g) => ({ ...g, note: `Ajuste: ${g.preset}` })),
    ...(pedals ? [{ kind: 'Pedales', name: pedals, photo: undefined, note: 'Freno con célula de carga' }] : []),
  ]
  if (!items.length) return null
  return (
    <div class="panel periph-gear">
      <h2>Según MOZA Pit House</h2>
      <ul>
        {items.map((g) => (
          <li key={g.kind}>
            {g.photo && <img src={g.photo} alt="" />}
            <small>{g.kind}</small>
            <b>{g.name}</b>
            {g.note && <span class="muted">{g.note}</span>}
          </li>
        ))}
      </ul>
      {moza.degrees !== undefined && <p class="periph-hat">Giro <b>{moza.degrees}°</b> · Fuerza <b>{moza.ffb}%</b> · Par máximo <b>{moza.torque}%</b></p>}
      <p class="muted">Son los últimos ajustes que has cargado en Pit House.</p>
    </div>
  )
}

interface Pad {
  key: string
  name: string
  fields: Field[]
  /** último valor de cada campo (ver `readReport`); sin entrada = el aparato aún no lo ha mandado */
  values: Map<Field, number>
  tested: Set<string>
  last?: string
  /** pedales que no son de MOZA, reconocidos por su identificador */
  pedalSet?: PedalSet
}

// Windows presenta los T-LCM de casa como «T-Rudder» (044F:B679).
// Sus ejes X e Y descansan en el máximo y bajan al pisar (medido): `reversed` los pone al derecho.
interface PedalSet { name: string; reversed: string[]; roles: Record<string, Role> }
const PEDAL_SETS: Record<string, PedalSet> = { '1103:46713': { name: 'Thrustmaster T-LCM', reversed: ['X', 'Y'], roles: { X: 'gas', Y: 'brake' } } }


const ROLES = { '': 'Sin asignar', wheel: 'Volante', gas: 'Acelerador', brake: 'Freno', clutch: 'Embrague', hand: 'Freno de mano' }
type Role = keyof typeof ROLES
const DEFAULT_ROLE: Record<string, Role> = { X: 'wheel', Dirección: 'wheel', Acelerador: 'gas', Freno: 'brake', Embrague: 'clutch' }
const HAT = ['arriba', 'arriba derecha', 'derecha', 'abajo derecha', 'abajo', 'abajo izquierda', 'izquierda', 'arriba izquierda']
const ROLES_KEY = 'racelife-hid-roles'
const savedRoles = (): Record<string, Role> => {
  try {
    return JSON.parse(localStorage.getItem(ROLES_KEY) ?? '{}')
  } catch {
    return {}
  }
}
const LOCK_DEG = 270 // lo que gira el dibujo a cada lado con el volante a tope

/** Barra de pedal como las de Pit House: el número arriba (0–100) y se llena desde abajo. */
function Pedal({ kind, value }: { kind: 'gas' | 'brake' | 'clutch' | 'hand'; value: number }) {
  const label = ROLES[kind]
  const n = Math.round(value * 100)
  return (
    <figure class={`pedal ${kind}`}>
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={n}>
        <i style={{ height: `${n}%` }} />
        <b>{n}</b>
      </div>
      <figcaption><small>{label}</small></figcaption>
    </figure>
  )
}

/** Volante que gira con la dirección (−1 izquierda … 1 derecha). Con datos de MOZA, tu aro y tus grados. */
function Wheel({ steer, photo, degrees }: { steer: number; photo?: string; degrees?: number }) {
  const turn = steer * (degrees ? degrees / 2 : LOCK_DEG)
  const amount = degrees ? `${Math.round(Math.abs(turn))}°` : `${Math.round(Math.abs(steer) * 100)}%`
  return (
    <figure class="wheel">
      {photo ? (
        <img src={photo} alt="Volante" style={{ transform: `rotate(${turn}deg)` }} />
      ) : (
        <svg viewBox="0 0 120 120" role="img" aria-label="Volante">
          <g style={{ transform: `rotate(${turn}deg)`, transformOrigin: '60px 60px' }} class="wheel-g">
            <circle cx="60" cy="60" r="50" class="rim" />
            <path d="M12 60h30M78 60h30M60 78v32" class="spoke" />
            <circle cx="60" cy="60" r="16" class="hub" />
            <path d="M60 6v12" class="mark" />
          </g>
        </svg>
      )}
      <figcaption><b>{/^0[°%]$/.test(amount) ? 'recto' : `${amount} ${steer < 0 ? 'izquierda' : 'derecha'}`}</b><small>Volante</small></figcaption>
    </figure>
  )
}

/** Comprobador de volante, aro, pedales y botoneras conectados al PC: qué botón es cada uno y cuánto se mueve cada eje. */
export function Peripherals() {
  const [pads, setPads] = useState<Pad[]>()
  const [, setFrame] = useState(0)
  const [roles, setRoles] = useState(savedRoles)
  const [info, setInfo] = useState<MozaInfo>()

  // se relee al volver a la ventana: es cuando vienes de cambiar algo en Pit House
  useEffect(() => {
    const read = () => void mozaApi()?.read().then((m) => setInfo(m ?? undefined), () => undefined)
    read()
    window.addEventListener('focus', read)
    return () => window.removeEventListener('focus', read)
  }, [])
  const raf = useRef(0)
  const find = useRef<() => void>(undefined)

  useEffect(() => {
    const api = hid()
    if (!api) return
    let dead = false
    let off: (() => void)[] = []
    // los volantes mandan cientos de informes por segundo: se apuntan todos y se pinta una vez por fotograma
    const redraw = () => (raf.current ||= requestAnimationFrame(() => { raf.current = 0; setFrame((n) => n + 1) }))
    const detach = () => { off.forEach((f) => f()); off = [] }
    const scan = async () => {
      const devices = (await api.getDevices()).filter((d) => isController(d.collections))
      const next: Pad[] = []
      const listeners: (() => void)[] = []
      for (const [i, d] of devices.entries()) {
        const fields = layout(d.collections)
        if (!fields.length) continue
        const pedalSet = PEDAL_SETS[`${d.vendorId}:${d.productId}`]
        const pad: Pad = { key: `${d.vendorId}:${d.productId}:${i}`, name: pedalSet?.name ?? (d.productName || 'Mando sin nombre'), fields, values: new Map(), tested: new Set(), pedalSet }
        const read = (e: { reportId: number; data: DataView }) => {
          for (const [f, v] of readReport(fields, e.reportId, e.data)) {
            if (f.kind === 'button' && v && !pad.values.get(f)) { pad.last = f.id; pad.tested.add(f.id) }
            pad.values.set(f, pedalSet?.reversed.includes(f.id) ? 1 - v : v)
          }
          redraw()
        }
        try {
          if (!d.opened) await d.open()
        } catch {
          continue // otro programa lo tiene en exclusiva
        }
        d.addEventListener('inputreport', read)
        listeners.push(() => d.removeEventListener('inputreport', read))
        next.push(pad)
      }
      if (dead) return listeners.forEach((f) => f())
      detach()
      off = listeners
      setPads(next)
    }
    const rescan = () => void scan().catch(() => setPads([]))
    find.current = () => void api.requestDevice({ filters: [{ usagePage: 1, usage: 4 }, { usagePage: 1, usage: 5 }, { usagePage: 1, usage: 8 }, { usagePage: 2 }] }).then(rescan, () => undefined)
    rescan()
    api.addEventListener('connect', rescan)
    api.addEventListener('disconnect', rescan)
    return () => {
      dead = true
      detach()
      api.removeEventListener('connect', rescan)
      api.removeEventListener('disconnect', rescan)
      cancelAnimationFrame(raf.current)
      raf.current = 0
    }
  }, [])

  const setRole = (key: string, role: Role) => {
    const next = { ...roles, [key]: role }
    setRoles(next)
    localStorage.setItem(ROLES_KEY, JSON.stringify(next))
  }

  return (
    <div class="periph">
      <h2 class="section-title">Periféricos</h2>
      {info && <MozaGear moza={info} pedals={pads?.find((p) => p.pedalSet)?.name} />}
      {!hid() ? (
        <p class="panel muted">El comprobador de volante y pedales solo funciona en la app de Windows.</p>
      ) : !pads?.length ? (
        <div class="panel">
          <p class="muted">{pads ? 'No se ve ningún volante, pedales ni mando conectado. Enchúfalo y pulsa «Buscar periféricos».' : 'Buscando volante y pedales…'}</p>
          <button type="button" class="chip" onClick={() => find.current?.()}>Buscar periféricos</button>
        </div>
      ) : (
        pads.map((pad) => {
          const axes = pad.fields.filter((f) => f.kind === 'axis')
          const buttons = [...new Map(pad.fields.filter((f) => f.kind === 'button').map((f) => [f.id, f])).values()].sort((a, b) => +a.id - +b.id)
          const hats = pad.fields.filter((f) => f.kind === 'hat')
          // sin botones no es un volante: unos pedales sueltos también usan el eje X
          const roleOf = (f: Field): Role => {
            const saved = roles[`${pad.key}|${f.id}`]
            // unos pedales nunca son el volante, aunque su primer eje sea el X
            if (pad.pedalSet) return saved !== undefined && saved !== 'wheel' ? saved : pad.pedalSet.roles[f.id] ?? ''
            return saved ?? (f.id === 'X' && !buttons.length ? '' : DEFAULT_ROLE[f.id]) ?? ''
          }
          const wheel = axes.find((f) => roleOf(f) === 'wheel')
          const pedals = (['clutch', 'brake', 'gas', 'hand'] as const).flatMap((kind) => axes.filter((f) => roleOf(f) === kind).map((f) => ({ kind, f })))
          const down = buttons.filter((f) => pad.values.get(f))
          const moza = /moza/i.test(pad.name) ? info : undefined
          return (
            <div class="panel periph-pad" key={pad.key}>
              <h2>{pad.name}</h2>
              <p class="muted">{buttons.length} botones · {axes.length} ejes{hats.length > 0 && ' · cruceta'}</p>
              {pad.values.size === 0 && <p class="muted">{buttons.length ? 'Mueve el volante o pulsa un botón para empezar.' : 'Pisa un pedal para empezar.'}</p>}

              {(wheel || pedals.length > 0) && (
                <div class="periph-rig">
                  {wheel && <Wheel steer={(pad.values.get(wheel) ?? 0.5) * 2 - 1} photo={moza?.rim?.photo} degrees={moza?.degrees} />}
                  {pedals.length > 0 && (
                    <div class="pedals">
                      {(['clutch', 'brake', 'gas', 'hand'] as const).map((kind) => {
                        // siempre las tres barras, como en Pit House; el freno de mano solo si lo hay
                        const f = pedals.find((p) => p.kind === kind)?.f
                        return (f || kind !== 'hand') && <Pedal key={kind} kind={kind} value={(f && pad.values.get(f)) ?? 0} />
                      })}
                    </div>
                  )}
                </div>
              )}

              {axes.length > 0 && (
                <ul class="periph-axes">
                  {axes.map((f) => {
                    const v = pad.values.get(f)
                    return (
                      <li key={f.id}>
                        <b>{f.id}</b>
                        <i><u style={{ width: `${(v ?? 0) * 100}%` }} /></i>
                        <em>{v === undefined ? '—' : `${Math.round(v * 100)}%`}</em>
                        <select aria-label={`Qué es el eje ${f.id}`} value={roleOf(f)} onChange={(e) => setRole(`${pad.key}|${f.id}`, (e.currentTarget as HTMLSelectElement).value as Role)}>
                          {Object.entries(ROLES).map(([value, label]) => <option value={value}>{label}</option>)}
                        </select>
                      </li>
                    )
                  })}
                </ul>
              )}

              {hats.map((f) => <p class="periph-hat" key={f.bit}>Cruceta: <b>{HAT[pad.values.get(f) ?? -1] ?? 'suelta'}</b></p>)}

              {buttons.length > 0 && (
                <>
                  <div class="periph-last" aria-live="polite">
                    <p><small>Pulsando</small><b>{down.length ? down.map((f) => f.id).join(' + ') : '—'}</b></p>
                    <p><small>Último botón</small><b>{pad.last ?? '—'}</b></p>
                    <p><small>Probados</small><b>{pad.tested.size} / {buttons.length}</b></p>
                    <button type="button" class="chip" onClick={() => { pad.tested.clear(); pad.last = undefined; setFrame((n) => n + 1) }}>Reiniciar prueba</button>
                  </div>
                  {moza?.rim?.map && <RimMap rim={moza.rim} down={new Set(down.map((f) => f.id))} tested={pad.tested} />}
                  <ol class="periph-buttons">
                    {buttons.map((f) => <li key={f.id} class={pad.values.get(f) ? 'down' : pad.tested.has(f.id) ? 'done' : ''}>{f.id}</li>)}
                  </ol>
                </>
              )}
            </div>
          )
        })
      )}
    </div>
  )
}
