import { useEffect, useState } from 'preact/hooks'

/** Un aro de MOZA. El primero de la lista es el que llevas puesto. */
export interface MozaRim {
  code: string
  name: string
  photo?: string
  map?: string
  preset?: string
  brightness?: number
  /** % de vueltas en que empiezan a encenderse las luces y en que parpadean */
  shiftFrom?: number
  shiftAt?: number
  firmware?: string
}
interface Part { name?: string; photo?: string; preset?: string; firmware?: string }
/** Lo que el programa de MOZA (Pit House) sabe del equipo; lo lee la app de Windows (desktop/moza.cjs). */
export interface MozaInfo {
  version?: string
  rims: MozaRim[]
  base?: Part & Partial<Record<(typeof FORCES)[number][0] | 'degrees' | 'temp', number>>
  pedals?: Part
}
/** Un programa de volantes instalado en este PC (desktop/gear.cjs). */
interface GearProgram { name: string; version?: string; canOpen: boolean }
const api = () => (window as { petrolMoza?: { read(): Promise<MozaInfo | null>; programs?(): Promise<GearProgram[]>; open?(name: string): Promise<boolean> } }).petrolMoza

const FORCES = [
  ['ffb', 'Fuerza del juego'], ['torque', 'Par máximo'], ['speed', 'Velocidad máxima'], ['filter', 'Filtro'], ['spring', 'Muelle'], ['damper', 'Amortiguación'],
  ['friction', 'Fricción'], ['inertia', 'Inercia'], ['speedDamping', 'Amortiguación con la velocidad'], ['softLimit', 'Dureza del tope'],
] as const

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

/** Volante de GT de la casa (scripts/render-wheel.cjs), para quien no tiene foto del suyo. */
const WHEEL = `${import.meta.env.BASE_URL}art/periph/wheel.webp`

/** Tu aro girando contigo. Con el volante recto se ve el mapa de botones de MOZA: se enciende el que pulsas y quedan marcados los probados. */
export function LiveWheel({ rim, turn, down, tested }: { rim?: MozaRim; turn: number; down: Set<string>; tested: Set<string> }) {
  const spots = (rim?.map && RIM_SPOTS[rim.code]) || []
  return (
    <svg class={`px-wheel ${Math.abs(turn) > 6 ? 'turned' : ''}`} viewBox="0 85 1843 1270" role="img" aria-label={rim ? `Volante ${rim.name}` : 'Volante'}>
      <g style={{ transform: `rotate(${turn}deg)` }}>
        {rim?.photo ? <image href={rim.photo} x="201.5" width="1440" height="1440" /> : <image href={WHEEL} x="221.5" y="258" width="1400" height="924" />}
        {spots.map(([x, y, labels]) => labels.some(([id]) => down.has(String(id))) && <circle key={`${x}-${y}`} class="spot" cx={x} cy={y + 22} r="52" />)}
      </g>
      {rim?.map && (
        <g class="map">
          <image href={rim.map} width="1843" height="1440" />
          {spots.flatMap(([, , labels]) => labels).filter(([id]) => down.has(String(id)) || tested.has(String(id))).map(([id, x, y]) => (
            <g key={id} class={down.has(String(id)) ? 'on' : 'done'}>
              <circle cx={x} cy={y} r="42" />
              <text x={x} y={y}>{id}</text>
            </g>
          ))}
        </g>
      )}
    </svg>
  )
}

/** Tus aros, la base y los pedales de MOZA, con lo que Pit House tiene cargado en cada uno. */
export function MozaGear({ moza }: { moza: MozaInfo }) {
  const { base, pedals } = moza
  const items = [
    ...moza.rims.map((r, i) => ({ ...r, kind: i ? 'Otro aro' : 'Aro puesto', notes: [r.shiftFrom && r.shiftAt && `Luces de cambio del ${r.shiftFrom} al ${r.shiftAt} %`, r.brightness !== undefined && `Brillo ${r.brightness} %`] })),
    ...(base ? [{ ...base, kind: 'Base', notes: [base.temp !== undefined && `Motor a ${base.temp} °C`] }] : []),
    // Pit House recuerda pedales que ya no están: sin firmware leído hace poco, no se han conectado
    ...(pedals?.firmware ? [{ ...pedals, kind: 'Pedales', notes: [] }] : []),
  ]
  if (!items.length) return null
  return (
    <div class="panel px-gear">
      <h2>Tu equipo</h2>
      <ul>
        {items.map((g) => (
          <li key={g.kind + g.name}>
            {g.photo && <img src={g.photo} alt="" />}
            <div>
              <b>{g.name}</b>
              <span>{g.kind}</span>
              {[g.preset && `Ajuste ${g.preset}`, ...g.notes, g.firmware && `Firmware ${g.firmware}`].map((note) => note && <small key={note}>{note}</small>)}
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Cómo está ajustada la fuerza del volante ahora mismo. */
export function MozaForce({ base }: { base: NonNullable<MozaInfo['base']> }) {
  const rows = FORCES.filter(([key]) => base[key] !== undefined)
  if (!rows.length) return null
  return (
    <div class="panel px-force">
      <h2>Fuerza del volante</h2>
      <dl>
        {base.degrees !== undefined && <div><dt>Giro</dt><dd>{base.degrees}°</dd></div>}
        {rows.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{base[key]} %</dd></div>)}
      </dl>
      <p class="muted">Es lo último que cargaste en Pit House. Se cambia desde allí.</p>
    </div>
  )
}

/** Los programas de volantes, pedales y pantallas que hay en el PC. */
export function GearPrograms({ programs, moza }: { programs: GearProgram[]; moza?: MozaInfo }) {
  const [failed, setFailed] = useState('')
  if (!programs.length) return null
  const open = (name: string) => void api()!.open!(name).then((ok) => setFailed(ok ? '' : name), () => setFailed(name))
  return (
    <div class="panel px-programs">
      <h2>Programas de tu equipo</h2>
      <ul>
        {programs.map((p) => (
          <li key={p.name}>
            <b>{p.name}</b>
            <span class="muted">{/^moza/i.test(p.name) ? moza?.version ?? p.version : p.version}</span>
            {p.canOpen && <button type="button" onClick={() => open(p.name)}>Abrir</button>}
          </li>
        ))}
      </ul>
      {failed && <p class="notice bad" role="alert">No se pudo abrir {failed}. Ábrelo desde el menú Inicio de Windows.</p>}
    </div>
  )
}

/** Lo que dicen ahora los programas del equipo; se relee al volver a la ventana, que es cuando vienes de cambiar algo allí. */
export function useGear(): { moza?: MozaInfo; programs: GearProgram[] } {
  const [moza, setMoza] = useState<MozaInfo>()
  const [programs, setPrograms] = useState<GearProgram[]>([])
  useEffect(() => {
    const read = () => void api()?.read().then((m) => setMoza(m ?? undefined), () => undefined)
    read()
    void api()?.programs?.().then(setPrograms, () => undefined)
    addEventListener('focus', read)
    return () => removeEventListener('focus', read)
  }, [])
  return { moza, programs }
}
