// GPS sobre el mapa (ruta recorrida y camiones de TruckersMP) y cuadro de instrumentos con los indicadores del camión.
import { useEffect, useRef, useState } from 'preact/hooks'
import { mapOffset, toLatLon } from '../../truck/gameMap'
import { type Indicators, type Job, type TruckGame, type TruckSample } from '../../truck/logbook'
import { dist, speed, speedUnit, type Units } from '../../truck/units'

export interface Other { x: number; z: number; heading: number }

/** Lee la respuesta del rastreador de TruckersMP; lo que no encaje se descarta. */
export function parseOnline(json: unknown): Other[] {
  const data = (json as { Data?: unknown })?.Data
  if (!Array.isArray(data)) return []
  return data.flatMap((p: Record<string, unknown>) => {
    const x = Number(p.X ?? p.x), z = Number(p.Y ?? p.y)
    return Number.isFinite(x) && Number.isFinite(z) ? [{ x, z, heading: Number(p.Heading ?? p.heading) || 0 }] : []
  })
}

/** Servidores de TruckersMP. El número es el `mapid` de api.truckersmp.com/v2/servers, que es lo que pide el rastreador. */
export const ONLINE_SERVERS: Record<TruckGame, [id: number, name: string][]> = {
  ETS2: [[2, 'Simulation 1'], [41, 'Simulation 2'], [7, 'Arcade'], [50, 'ProMods'], [51, 'ProMods Arcade'], [15, '[US] Simulation'], [30, '[Asia] Simulation']],
  ATS: [[10, '[US] Simulation'], [8, 'Simulation (EU)'], [45, '[US] Arcade']],
}

/** Camiones de otros conductores alrededor del tuyo (TruckersMP, ETS2 y ATS), cada 8 s mientras esté activado. */
export function useOnline(on: boolean, server: number, at?: { x: number; z: number }) {
  const [others, setOthers] = useState<Other[]>([])
  const [error, setError] = useState('')
  const x = at && Math.round(at.x / 500), z = at && Math.round(at.z / 500)
  useEffect(() => {
    if (!on || x === undefined || z === undefined) { setOthers([]); setError(''); return }
    let live = true
    const go = () => {
      const r = 6000
      // el rastreador quiere y1 > y2 (arriba del mapa primero); al revés devuelve vacío
      fetch(`https://tracker.ets2map.com/v3/area?x1=${x * 500 - r}&y1=${z * 500 + r}&x2=${x * 500 + r}&y2=${z * 500 - r}&server=${server}`)
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
        .then((j) => { if (live) { setOthers(parseOnline(j)); setError('') } })
        .catch(() => { if (live) setError('No se pudo leer TruckersMP') })
    }
    go()
    const id = setInterval(go, 8000)
    return () => { live = false; clearInterval(id) }
  }, [on, server, x, z])
  return { others, error }
}

/** Capa sobre el mapa centrada en el camión: la ruta que llevas y los camiones de otros. */
export function RouteOverlay({ game, at, zoom, route, others, dest, destName }: { game: TruckGame; at: [number, number]; zoom: number; route: [number, number][]; others: Other[]; dest?: [number, number]; destName?: string }) {
  const px = (x: number, z: number) => mapOffset(at, toLatLon(game, x, z), zoom)
  const pts = route.map(([x, z]) => px(x, z).map((n) => Math.round(n)).join(',')).join(' ')
  return (
    <svg class="td-gps" width="2" height="2" aria-hidden="true">
      {dest && (() => {
        const [dx, dy] = px(dest[0], dest[1]).map(Math.round)
        return (
          <g>
            <line x1="0" y1="0" x2={dx} y2={dy} class="td-guide" />
            <g transform={`translate(${dx} ${dy})`} class="td-dest">
              <circle r="9" class="td-dest-dot" />
              <path d="M-2-6v14M-2-6h9l-2 3.500 2 3.500h-9" class="td-dest-flag" />
              {destName && <text y="-16" class="td-dest-name">{destName}</text>}
            </g>
          </g>
        )
      })()}
      {route.length > 1 && <polyline points={pts} class="td-trail" />}
      {others.map((o, i) => {
        const [dx, dy] = px(o.x, o.z)
        return Math.abs(dx) < 1400 && Math.abs(dy) < 1000 ? <circle key={i} cx={Math.round(dx)} cy={Math.round(dy)} r="4.5" class="td-other" /> : null
      })}
    </svg>
  )
}

const warnings = (i: Indicators) => [i.warnFuel && 'Poco combustible', i.warnAdblue && 'Poco AdBlue', i.warnAir && 'Presión de aire', i.warnOil && 'Presión de aceite', i.warnWater && 'Temperatura del motor', i.warnBattery && 'Batería'].filter((w): w is string => !!w)

const GEAR = (g: number) => (g > 0 ? String(g) : g < 0 ? `R${-g > 1 ? -g : ''}` : 'N')

const ICON: Record<string, string> = {
  coolant: 'M10 3a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0zM3 20c1.500-1.200 3 1.200 4.500 0M16.500 20c1.500-1.200 3 1.200 4.500 0',
  oil: 'M3 11h11l3-3h4M6 11v6h9v-6M19.500 14c0 1.500-1.500 3-1.500 3s-1.500-1.500-1.500-3 1.500-3 1.500-3 1.500 1.500 1.500 3z',
  route: 'M5 19a2 2 0 1 0 0-.1M19 5a2 2 0 1 0 0-.1M7 19h6a4 4 0 0 0 0-8h-2a4 4 0 0 1 0-8h6',
  fuel: 'M4 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16M3 21h12M6 8h6M14 9h2l2 2v6a1.500 1.500 0 0 0 3 0V9l-2-2',
  leaf: 'M5 19C5 10 11 5 20 4c0 9-5 15-13 15M5 19l8-8',
  left: 'M14 5 5 12l9 7v-4.500h5v-5h-5z', right: 'M10 5l9 7-9 7v-4.500H5v-5h5z',
  low: 'M4 8c6-1 9 0 11 4s-2 6-6 6c-3 0-4-2-5-5zM16 9h5M16 12h5M16 15h5', high: 'M4 8c6-1 9 0 11 4s-2 6-6 6c-3 0-4-2-5-5zM16 7h5M16 10h5M16 13h5M16 16h5',
  park: 'M3 12h4M17 12h4M12 5v14M12 8a4 4 0 100 8', beacon: 'M8 18h8v-5a4 4 0 00-8 0zM5 18h14M12 3v3M4.500 6.500l2 2M19.500 6.500l-2 2',
  wipers: 'M3 19 19 8M3 19l8-3M7 12l7-4', hand: 'M12 3a9 9 0 100 18 9 9 0 000-18zM9.500 16.500v-9h3.500a2.700 2.700 0 010 5.400H9.500',
  cruise: 'M4 17a8 8 0 1116 0M12 17l4-6M7 17h1M16 17h1', hazard: 'M12 4 3 20h18zM12 10v4.500M12 17v.5', reverse: 'M12 3v14M6 11l6 6 6-6M5 21h14', retarder: 'M4 6h16M4 12h12M4 18h8',
}
/* ---- Cuadro digital RaceLife: diseño propio. Dos diales grandes (velocidad y rpm), panel central con pantallas y testigos abajo. ---- */
type Pt = [number, number]
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b)
const trunc = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t)
const rd = (n: number) => Math.round(n * 10) / 10
const polar = (cx: number, cy: number, r: number, deg: number): Pt => { const a = (deg * Math.PI) / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)] }
const arcD = (cx: number, cy: number, r: number, a0: number, a1: number) => { const [x0, y0] = polar(cx, cy, r, a0), [x1, y1] = polar(cx, cy, r, a1); return `M${rd(x0)} ${rd(y0)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${rd(x1)} ${rd(y1)}` }
/** Los dos diales abren por abajo: 0 a 135° (abajo a la izquierda) y el máximo a 405° (abajo a la derecha). */
const sweep = (v: number, max: number) => 135 + (clamp(v, 0, max) / max) * 270

function Ico({ id, x, y, s, on, tone, label }: { id: string; x: number; y: number; s: number; on?: boolean; tone?: string; label: string }) {
  return <svg x={x} y={y} width={s} height={s} viewBox="0 0 24 24" class={`cl-ico ${tone ?? ''}${on ? ' on' : ''}`} role="img" aria-label={label}><title>{label}</title><path d={ICON[id]} /></svg>
}

function SpeedDial({ cx, cy, r, v, max, over }: { cx: number; cy: number; r: number; v: number; max: number; over: boolean }) {
  const a = sweep(v, max), [kx, ky] = polar(cx, cy, r, a)
  const marks = []
  for (let x = 0; x <= max; x += 10) {
    const big = x % 20 === 0, t = sweep(x, max)
    const [x0, y0] = polar(cx, cy, r - 30, t), [x1, y1] = polar(cx, cy, r - (big ? 48 : 40), t)
    marks.push(<line key={`t${x}`} x1={x0} y1={y0} x2={x1} y2={y1} class={big ? 'cl-tick big' : 'cl-tick'} />)
    if (big) { const [lx, ly] = polar(cx, cy, r - 74, t); marks.push(<text key={`n${x}`} x={lx} y={ly + 10} class="cl-num" text-anchor="middle">{x}</text>) }
  }
  return (
    <g>
      <path d={arcD(cx, cy, r, 135, 405)} class="cl-track" />
      {v > 0.5 && <path d={arcD(cx, cy, r, 135, a)} class={`cl-lit${over ? ' over' : ''}`} />}
      {marks}
      <circle cx={kx} cy={ky} r="17" class={`cl-knob${over ? ' over' : ''}`} />
    </g>
  )
}

function RpmDial({ cx, cy, r, v }: { cx: number; cy: number; r: number; v: number }) {
  const seg = []
  for (let n = 0; n <= 50; n++) {
    const x = n / 2, t = sweep(x, 25), [x0, y0] = polar(cx, cy, r - 26, t), [x1, y1] = polar(cx, cy, r + 14, t)
    const lit = x <= v + 0.01 && v > 0.2
    seg.push(<line key={n} x1={x0} y1={y0} x2={x1} y2={y1} class={`cl-seg${lit ? (x >= 22 ? ' hot' : ' lit') : ''}`} />)
  }
  const nums = [0, 5, 10, 15, 20, 25].map((x) => { const [lx, ly] = polar(cx, cy, r - 62, sweep(x, 25)); return <text key={x} x={lx} y={ly + 10} class="cl-num" text-anchor="middle">{x}</text> })
  return <g>{seg}{nums}</g>
}

const PAGES = ['Resumen', 'Niveles', 'Camión', 'Viaje'] as const

function Level({ y, label, text, frac, warn }: { y: number; label: string; text: string; frac: number; warn?: boolean }) {
  return (
    <g>
      <text x="654" y={y} class="cl-l">{label}</text><text x="946" y={y} class={`cl-v${warn ? ' warn' : ''}`} text-anchor="end">{text}</text>
      <rect x="654" y={y + 10} width="292" height="7" rx="3.500" class="cl-bar" /><rect x="654" y={y + 10} width={Math.max(0, clamp(frac, 0, 1) * 292)} height="7" rx="3.500" class={`cl-bar on${warn ? ' warn' : ''}`} />
    </g>
  )
}
function Row({ y, label, text, size, warn }: { y: number; label: string; text: string; size?: number; warn?: boolean }) {
  return <g><text x="654" y={y} class="cl-l" font-size={size}>{label}</text><text x="946" y={y} class={`cl-v${warn ? ' warn' : ''}`} text-anchor="end" font-size={size ? size + 3 : undefined}>{text}</text></g>
}

/** Valor que persigue al real cada fotograma: las agujas se deslizan en vez de saltar con cada dato de la telemetría. */
function useSmooth(target: number, tau = 110) {
  const goal = useRef(target), cur = useRef(target)
  const [v, setV] = useState(target)
  goal.current = target
  useEffect(() => {
    let raf = 0, last = performance.now()
    const step = (now: number) => {
      const dt = Math.min(100, now - last)
      last = now
      const d = goal.current - cur.current
      const next = Math.abs(d) < 0.01 ? goal.current : cur.current + d * (1 - Math.exp(-dt / tau)) // constante de tiempo: igual de suave a 30 que a 144 fps
      if (next !== cur.current) { cur.current = next; setV(next) }
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [tau])
  return v
}

export function Cluster({ s, u, job }: { s: TruckSample; u: Units; job?: Job }) {
  const [page, setPage] = useState(0)
  const [ack, setAck] = useState('')
  const i: Indicators | undefined = s.ind
  const imp = u.distance === 'mi'
  const k = imp ? 1 / 1.609344 : 1
  const vmax = imp ? 90 : 140
  const over = s.limit > 0 && s.kmh > s.limit + 1
  const warn = i ? warnings(i) : []
  const wkey = warn.join('|')
  const popup = !!wkey && wkey !== ack
  const pct = (v: number, max: number) => (max > 0 ? clamp(v / max, 0, 1) : 0)
  const clock = new Date().toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })
  const press = (fn: () => void) => (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn() } }
  const avg = job && job.km > 1 ? (job.fuelL / job.km) * 100 : 0
  const temp = (n?: number) => (n && n > 0 ? `${Math.round(n)} °C` : '—')
  const spd = speed(s.kmh, u).split(' ')[0]
  const rpm = i ? i.rpm : 0
  const shownKmh = useSmooth(s.kmh * k), shownRpm = useSmooth(rpm / 100)
  const tone = s.truckDamage > 0.25 ? '#ff4d4d' : s.truckDamage > 0.05 ? '#ffb020' : '#4bd16f'
  const lamps: [string, boolean | undefined, string, string][] = [
    ['low', i?.low, 'green', 'Luz de cruce'], ['high', i?.high, 'blue', 'Luz de carretera'], ['park', i?.park, 'green', 'Luz de posición'], ['hazard', i?.hazard, 'amber blink', 'Emergencia'],
    ['beacon', i?.beacon, 'amber', 'Rotativo'], ['wipers', i?.wipers, '', 'Limpiaparabrisas'], ['hand', i?.handbrake, 'red', 'Freno de mano'], ['cruise', i?.cruise, 'green', 'Control de crucero'],
    ['retarder', !!i && i.retarder > 0, '', 'Retarder'], ['reverse', i?.reverse, '', 'Marcha atrás'],
  ]
  return (
    <section class="td-card td-cluster">
      <h3>Cuadro del camión</h3>
      <div class="cl-hood">
        <svg class="cl" viewBox="0 0 1600 650" role="group" aria-label="Cuadro de instrumentos">
          <defs>
            <linearGradient id="cl-glass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#101621" /><stop offset="1" stop-color="#05070b" /></linearGradient>
            <radialGradient id="cl-glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#7fb4ff" stop-opacity=".1" /><stop offset="1" stop-color="#7fb4ff" stop-opacity="0" /></radialGradient>
          </defs>
          <rect x="6" y="6" width="1588" height="638" rx="70" fill="url(#cl-glass)" stroke="rgba(255,255,255,.1)" stroke-width="3" />
          <circle cx="360" cy="320" r="300" fill="url(#cl-glow)" /><circle cx="1240" cy="320" r="300" fill="url(#cl-glow)" />

          <SpeedDial cx={360} cy={320} r={235} v={shownKmh} max={vmax} over={over} />
          <text x="360" y="372" class={`cl-speed${over ? ' over' : ''}`} text-anchor="middle">{spd}</text>
          <text x="360" y="420" class="cl-unit" text-anchor="middle">{speedUnit(u)}</text>
          {s.limit > 0 && (
            <g aria-label={`Límite ${Math.round(s.limit * k)}`}><circle cx="360" cy="518" r="34" fill="#fff" stroke={over ? '#ff2d20' : '#e23a30'} stroke-width="9" /><text x="360" y="530" class="cl-lim" text-anchor="middle">{Math.round(s.limit * k)}</text></g>
          )}

          <RpmDial cx={1240} cy={320} r={235} v={shownRpm} />
          <text x="1240" y="372" class="cl-gear" text-anchor="middle">{i ? GEAR(i.gear) : '–'}</text>
          <text x="1240" y="420" class="cl-unit" text-anchor="middle">{i ? `${Math.round(rpm)} rpm` : 'rpm'}</text>
          <g opacity={i?.handbrake ? 1 : 0.18} aria-label="Freno de mano"><circle cx="1240" cy="234" r="24" fill="none" stroke="#ff4d4d" stroke-width="5" /><text x="1240" y="244" class="cl-p" text-anchor="middle">P</text></g>

          <rect x="622" y="76" width="356" height="426" rx="38" class="cl-panel" />
          <Ico id="left" x={646} y={100} s={46} on={i?.left} tone="blink green fill" label="Intermitente izquierdo" />
          <Ico id="right" x={908} y={100} s={46} on={i?.right} tone="blink green fill" label="Intermitente derecho" />
          <text x="800" y="140" class="cl-clock" text-anchor="middle">{clock}</text>
          <text x="800" y="172" class={`cl-sub${i?.cruise ? ' green' : ''}`} text-anchor="middle">{i?.cruise ? `Crucero ${Math.round(i.cruiseKmh * k)}` : temp(i?.water)}</text>
          <line x1="654" y1="196" x2="946" y2="196" class="cl-rule" />

          {popup ? (
            <g role="alertdialog" aria-label="Aviso">
              <rect x="646" y="214" width="308" height="214" rx="24" class="cl-alert" />
              <circle cx="800" cy="262" r="26" fill="none" stroke="#ff4d4d" stroke-width="5" /><text x="800" y="274" class="cl-p" text-anchor="middle">!</text>
              {warn.slice(0, 3).map((w, n) => <text key={w} x="800" y={322 + n * 34} class="cl-v warn" text-anchor="middle">{w}</text>)}
              <g role="button" tabindex={0} aria-label="Entendido" class="cl-hit" onClick={() => setAck(wkey)} onKeyDown={press(() => setAck(wkey))}>
                <rect x="720" y="428" width="160" height="42" rx="21" class="cl-pill on" /><text x="800" y="457" class="cl-pilltxt on" text-anchor="middle">Entendido</text>
              </g>
            </g>
          ) : (
            <g>
              <text x="654" y="232" class="cl-title">{PAGES[page]}</text>
              {page === 0 && (
                <g>
                  <Row y={276} label="Consumo" text={avg > 0 ? `${avg.toFixed(1)} l/100 km` : '—'} />
                  <Row y={324} label="Autonomía" text={i && i.range > 0 ? dist(i.range, u) : '—'} />
                  <Row y={372} label="Al destino" text={i && i.navKm > 0 ? dist(i.navKm, u, 0) : '—'} />
                  <Row y={420} label="Llegada en" text={i && i.navMin > 0 ? `${Math.round(i.navMin)} min` : '—'} />
                  <Row y={468} label="Cuentakilómetros" text={dist(s.odo, u, 0)} />
                </g>
              )}
              {page === 1 && (i ? (
                <g>
                  <Level y={262} label="Combustible" text={`${Math.round(pct(s.fuel, i.fuelMax) * 100)} %`} frac={pct(s.fuel, i.fuelMax)} warn={i.warnFuel} />
                  <Level y={314} label="AdBlue" text={`${Math.round(pct(i.adblue, i.adblueMax) * 100)} %`} frac={pct(i.adblue, i.adblueMax)} warn={i.warnAdblue} />
                  <Level y={366} label="Aire" text={`${Math.round(i.air)} psi`} frac={i.air / 130} warn={i.warnAir} />
                  <Level y={418} label="Aceite" text={`${Math.round(i.oil)} psi`} frac={i.oil / 80} warn={i.warnOil} />
                  <Row y={468} label="Refrigerante · aceite" text={`${temp(i.water)} · ${temp(i.oilTemp)}`} size={22} warn={i.warnWater} />
                </g>
              ) : <text x="800" y="340" class="cl-l" text-anchor="middle">Sin datos de los testigos</text>)}
              {page === 2 && (
                <g>
                  <g aria-label={`Daños: ${Math.round(s.truckDamage * 100)} %`}>
                    {s.trailer && <rect x="668" y="396" width="42" height="84" rx="8" fill="rgba(255,255,255,.16)" />}
                    <rect x="664" y="256" width="50" height="132" rx="14" fill={tone} /><rect x="672" y="266" width="34" height="24" rx="8" fill="#0b1220" opacity=".75" />
                  </g>
                  <text x="740" y="282" class="cl-l">Modelo</text><text x="946" y="282" class="cl-v" text-anchor="end">{trunc(s.model || s.brand || "—", 9)}</text>
                  <text x="740" y="326" class="cl-l">Matrícula</text><text x="946" y="326" class="cl-v" text-anchor="end">{s.plate || '—'}</text>
                  <text x="740" y="370" class="cl-l">Camión</text><text x="946" y="370" class={`cl-v${s.truckDamage > 0.05 ? ' warn' : ''}`} text-anchor="end">{Math.round(s.truckDamage * 100)} %</text>
                  <text x="740" y="414" class="cl-l">Carga</text><text x="946" y="414" class={`cl-v${s.cargoDamage > 0.01 ? ' warn' : ''}`} text-anchor="end">{s.job ? `${Math.round(s.cargoDamage * 100)} %` : '—'}</text>
                  <text x="740" y="458" class="cl-l">Remolque</text><text x="946" y="458" class="cl-v" text-anchor="end">{s.trailer ? 'Sí' : 'No'}</text>
                </g>
              )}
              {page === 3 && (job ? (
                <g>
                  <Row y={262} label="De" text={trunc(job.info.from || '—', 15)} size={23} />
                  <Row y={298} label="A" text={trunc(job.info.to || '—', 15)} size={23} />
                  <Row y={334} label="Carga" text={trunc(job.info.cargo || '—', 15)} size={23} />
                  <Row y={370} label="Recorrido" text={`${dist(job.km, u, 1)}${job.info.plannedKm > 0 ? ` / ${dist(job.info.plannedKm, u)}` : ''}`} size={23} />
                  <Row y={406} label="Vel. máxima" text={speed(job.topKmh, u)} size={23} />
                  <Row y={442} label="Gasto" text={`${Math.round(job.fuelL)} l`} size={23} />
                  <Row y={478} label="Multas" text={String(job.fineCount)} size={23} warn={job.fineCount > 0} />
                </g>
              ) : <text x="800" y="340" class="cl-l" text-anchor="middle">Sin encargo en marcha</text>)}
            </g>
          )}
          <g role="tablist" aria-label="Pantallas del cuadro">
            {PAGES.map((n, p) => (
              <g key={n} role="tab" aria-selected={p === page} tabindex={0} class="cl-hit" onClick={() => setPage(p)} onKeyDown={press(() => setPage(p))}>
                <rect x={622 + p * 90} y="516" width="86" height="40" rx="20" class={`cl-pill${p === page ? ' on' : ''}`} />
                <text x={665 + p * 90} y="543" class={`cl-pilltxt${p === page ? ' on' : ''}`} text-anchor="middle">{n}</text>
              </g>
            ))}
          </g>

          <g>{lamps.map(([id, on, t, label], n) => <Ico key={id} id={id} x={528 + n * 54} y={582} s={38} on={on} tone={t} label={label} />)}</g>
          <text x="110" y="618" class="cl-odo">{dist(s.odo, u, 0)}</text>
          <text x="1490" y="618" class="cl-odo" text-anchor="end">{i && i.range > 0 ? dist(i.range, u) : ''}</text>
        </svg>
      </div>
      {!i && <small class="td-muted">Tu versión del plugin de telemetría no envía los testigos; velocidad y cuentakilómetros sí.</small>}
    </section>
  )
}

/** Zoom más alto (4–13) con el que el camión y el destino caben en un mapa de `w`×`h` píxeles. */
export function fitZoom(game: TruckGame, from: [number, number], to: [number, number], w: number, h: number): number {
  const a = toLatLon(game, from[0], from[1]), b = toLatLon(game, to[0], to[1])
  for (let z = 13; z > 4; z--) {
    const [dx, dy] = mapOffset(a, b, z)
    if (Math.abs(dx) < w / 2 - 70 && Math.abs(dy) < h / 2 - 70) return z
  }
  return 4
}
