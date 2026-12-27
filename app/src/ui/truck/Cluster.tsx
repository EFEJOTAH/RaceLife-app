// Cuadro digital del camión: velocidad y revoluciones a los lados, pantalla con cuatro páginas en el centro y testigos abajo.
import { useEffect, useRef, useState } from 'preact/hooks'
import type { Indicators, Job, TruckSample } from '../../truck/logbook'
import { consumption, dist, num, speed, speedUnit, toUnit, volume, type Units } from '../../truck/units'
import { useWidth } from '../activities/useWidth'
import { clamp, Lamp, Level, Row, RpmDial, SpeedDial, type LampId } from './dials'

const PAGES = ['Resumen', 'Niveles', 'Camión', 'Viaje'] as const
type Page = (typeof PAGES)[number]

const warnings = (i: Indicators | undefined): string[] =>
  !i ? [] : ([
    [i.warnFuel, 'Poco combustible'], [i.warnAdblue, 'Poco AdBlue'], [i.warnAir, 'Presión de aire'],
    [i.warnOil, 'Presión de aceite'], [i.warnWater, 'Temperatura del motor'], [i.warnBattery, 'Batería'],
  ] as const).filter(([on]) => on).map(([, text]) => text)

const gearLabel = (g: number) => (g > 0 ? String(g) : g < 0 ? `R${g < -1 ? -g : ''}` : 'N')
const temperature = (n?: number) => (n && n > 0 ? `${Math.round(n)} °C` : '—')
const short = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text || '—')
const percent = (share: number) => `${Math.round(share * 100)} %`

/** Valor que persigue al real cada fotograma: las agujas se deslizan en vez de saltar con cada dato de la telemetría. */
function useSmooth(target: number, tau = 110) {
  const goal = useRef(target)
  const current = useRef(target)
  const [value, setValue] = useState(target)
  goal.current = target
  useEffect(() => {
    let raf = 0
    let last = performance.now()
    const step = (now: number) => {
      const dt = Math.min(100, now - last)
      last = now
      const gap = goal.current - current.current
      // con constante de tiempo se ve igual de suave a 30 que a 144 fps
      const next = Math.abs(gap) < 0.01 ? goal.current : current.current + gap * (1 - Math.exp(-dt / tau))
      if (next !== current.current) {
        current.current = next
        setValue(next)
      }
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [tau])
  return value
}

/** Botón dentro del dibujo: responde también al teclado. */
const press = (run: () => void) => ({
  tabindex: 0,
  onClick: run,
  onKeyDown: (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    run()
  },
})

const Empty = ({ text }: { text: string }) => <text x="800" y="340" class="cl-l" text-anchor="middle">{text}</text>

function Screen({ page, s, u, job }: { page: Page; s: TruckSample; u: Units; job?: Job }) {
  const i = s.ind
  switch (page) {
    case 'Resumen':
      return (
        <g>
          <Row y={276} label="Consumo" text={consumption(job && job.km > 1 ? (job.fuelL / job.km) * 100 : 0, u)} />
          <Row y={324} label="Autonomía" text={i && i.range > 0 ? dist(i.range, u) : '—'} />
          <Row y={372} label="Al destino" text={i && i.navKm > 0 ? dist(i.navKm, u) : '—'} />
          <Row y={420} label="Llegada en" text={i && i.navMin > 0 ? `${Math.round(i.navMin)} min` : '—'} />
          <Row y={468} label="Cuentakilómetros" text={dist(s.odo, u)} />
        </g>
      )
    case 'Niveles': {
      if (!i) return <Empty text="Sin datos de los testigos" />
      const fuel = i.fuelMax > 0 ? clamp(s.fuel / i.fuelMax, 0, 1) : 0
      const adblue = i.adblueMax > 0 ? clamp(i.adblue / i.adblueMax, 0, 1) : 0
      return (
        <g>
          <Level y={262} label="Combustible" text={percent(fuel)} share={fuel} warn={i.warnFuel} />
          <Level y={314} label="AdBlue" text={percent(adblue)} share={adblue} warn={i.warnAdblue} />
          <Level y={366} label="Aire" text={`${Math.round(i.air)} psi`} share={i.air / 130} warn={i.warnAir} />
          <Level y={418} label="Aceite" text={`${Math.round(i.oil)} psi`} share={i.oil / 80} warn={i.warnOil} />
          <Row y={468} label="Refrigerante · aceite" text={`${temperature(i.water)} · ${temperature(i.oilTemp)}`} size={22} warn={i.warnWater} />
        </g>
      )
    }
    case 'Camión': {
      const tone = s.truckDamage > 0.25 ? '#ff4d4d' : s.truckDamage > 0.05 ? '#ffb020' : '#4bd16f'
      return (
        <g>
          <g aria-label={`Daños: ${percent(s.truckDamage)}`}>
            {s.trailer && <rect x="668" y="396" width="42" height="84" rx="8" fill="rgba(255,255,255,.16)" />}
            <rect x="664" y="256" width="50" height="132" rx="14" fill={tone} />
            <rect x="672" y="266" width="34" height="24" rx="8" fill="#0b1220" opacity=".75" />
          </g>
          <Row left={740} y={282} label="Modelo" text={short(s.model || s.brand, 9)} />
          <Row left={740} y={326} label="Matrícula" text={s.plate || '—'} />
          <Row left={740} y={370} label="Camión" text={percent(s.truckDamage)} warn={s.truckDamage > 0.05} />
          <Row left={740} y={414} label="Carga" text={s.job ? percent(s.cargoDamage) : '—'} warn={s.cargoDamage > 0.01} />
          <Row left={740} y={458} label="Remolque" text={s.trailer ? 'Sí' : 'No'} />
        </g>
      )
    }
    case 'Viaje':
      if (!job) return <Empty text="Sin encargo en marcha" />
      return (
        <g>
          <Row y={262} label="De" text={short(job.info.from, 15)} size={23} />
          <Row y={298} label="A" text={short(job.info.to, 15)} size={23} />
          <Row y={334} label="Carga" text={short(job.info.cargo, 15)} size={23} />
          <Row y={370} label="Recorrido" text={`${dist(job.km, u, 1)}${job.info.plannedKm > 0 ? ` / ${dist(job.info.plannedKm, u)}` : ''}`} size={23} />
          <Row y={406} label="Vel. máxima" text={speed(job.topKmh, u)} size={23} />
          <Row y={442} label="Gasto" text={volume(job.fuelL, u)} size={23} />
          <Row y={478} label="Multas" text={String(job.fineCount)} size={23} warn={job.fineCount > 0} />
        </g>
      )
  }
}

/** Aviso de avería o de nivel bajo: tapa la pantalla hasta que lo aceptas. */
function Alert({ list, accept }: { list: string[]; accept: () => void }) {
  return (
    <g role="alertdialog" aria-label="Aviso">
      <rect x="646" y="214" width="308" height="214" rx="24" class="cl-alert" />
      <circle cx="800" cy="262" r="26" fill="none" stroke="#ff4d4d" stroke-width="5" />
      <text x="800" y="274" class="cl-p" text-anchor="middle">!</text>
      {list.slice(0, 3).map((w, n) => <text key={w} x="800" y={322 + n * 34} class="cl-v warn" text-anchor="middle">{w}</text>)}
      <g role="button" aria-label="Entendido" class="cl-hit" {...press(accept)}>
        <rect x="720" y="428" width="160" height="42" rx="21" class="cl-pill on" />
        <text x="800" y="457" class="cl-pilltxt on" text-anchor="middle">Entendido</text>
      </g>
    </g>
  )
}

export function Cluster({ s, u, job }: { s: TruckSample; u: Units; job?: Job }) {
  const [page, setPage] = useState<Page>('Resumen')
  const [accepted, setAccepted] = useState('')
  // en el móvil, las dos esferas arriba y la pantalla debajo, a un tamaño que se lea
  const [hood, width] = useWidth<HTMLDivElement>()
  const tall = width > 0 && width < 520
  const at = (x: number, y: number, k: number) => (tall ? `translate(${x} ${y}) scale(${k})` : undefined)
  const tab = tall ? 58 : 40
  const i = s.ind
  const list = warnings(i)
  const key = list.join('|')
  const over = s.limit > 0 && s.kmh > s.limit + 1
  const rpm = i?.rpm ?? 0
  const shownSpeed = useSmooth(toUnit(s.kmh, u))
  const shownRpm = useSmooth(rpm / 100)
  const limit = num(toUnit(s.limit, u))
  const lamps: [LampId, boolean | undefined, string, string][] = [
    ['low', i?.low, 'green', 'Luz de cruce'], ['high', i?.high, 'blue', 'Luz de carretera'], ['park', i?.park, 'green', 'Luz de posición'],
    ['hazard', i?.hazard, 'amber blink', 'Emergencia'], ['beacon', i?.beacon, 'amber', 'Rotativo'], ['wipers', i?.wipers, '', 'Limpiaparabrisas'],
    ['hand', i?.handbrake, 'red', 'Freno de mano'], ['cruise', i?.cruise, 'green', 'Control de crucero'],
    ['retarder', !!i && i.retarder > 0, '', 'Retarder'], ['reverse', i?.reverse, '', 'Marcha atrás'],
  ]
  return (
    <section class="td-card td-cluster">
      <h3>Cuadro del camión</h3>
      <div class="cl-hood" ref={hood}>
        <svg class={tall ? 'cl cl-tall' : 'cl'} viewBox={tall ? '0 0 1000 2000' : '0 0 1600 650'} role="group" aria-label="Cuadro de instrumentos">
          <defs>
            <linearGradient id="cl-glass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#101621" /><stop offset="1" stop-color="#05070b" /></linearGradient>
            <radialGradient id="cl-glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#7fb4ff" stop-opacity=".1" /><stop offset="1" stop-color="#7fb4ff" stop-opacity="0" /></radialGradient>
          </defs>
          <rect x="6" y="6" width={tall ? 988 : 1588} height={tall ? 1988 : 638} rx="70" fill="url(#cl-glass)" stroke="rgba(255,255,255,.1)" stroke-width="3" />
          <g transform={at(-92, -14, 0.95)}>
          <circle cx="360" cy="320" r="300" fill="url(#cl-glow)" />
          <SpeedDial cx={360} cy={320} r={235} value={shownSpeed} max={u.distance === 'mi' ? 90 : 140} over={over} />
          <text x="360" y="372" class={`cl-speed${over ? ' over' : ''}`} text-anchor="middle">{num(toUnit(s.kmh, u))}</text>
          <text x="360" y="420" class="cl-unit" text-anchor="middle">{speedUnit(u)}</text>
          {s.limit > 0 && (
            <g aria-label={`Límite ${limit}`}>
              <circle cx="360" cy="518" r="34" fill="#fff" stroke={over ? '#ff2d20' : '#e23a30'} stroke-width="9" />
              <text x="360" y="530" class="cl-lim" text-anchor="middle">{limit}</text>
            </g>
          )}

          </g>
          <g transform={at(-428, -14, 0.95)}>
          <circle cx="1240" cy="320" r="300" fill="url(#cl-glow)" />
          <RpmDial cx={1240} cy={320} r={235} value={shownRpm} />
          <text x="1240" y="372" class="cl-gear" text-anchor="middle">{i ? gearLabel(i.gear) : '–'}</text>
          <text x="1240" y="420" class="cl-unit" text-anchor="middle">{i ? `${Math.round(rpm)} rpm` : 'rpm'}</text>
          <g opacity={i?.handbrake ? 1 : 0.18} aria-hidden="true">
            <circle cx="1240" cy="206" r="24" fill="none" stroke="#ff4d4d" stroke-width="5" />
            <text x="1240" y="216" class="cl-p" text-anchor="middle">P</text>
          </g>

          </g>
          <g transform={at(-1500, 370, 2.5)}>
          <rect x="622" y="76" width="356" height="426" rx="38" class="cl-panel" />
          <Lamp id="left" x={646} y={100} size={46} on={i?.left} tone="blink green fill" label="Intermitente izquierdo" />
          <Lamp id="right" x={908} y={100} size={46} on={i?.right} tone="blink green fill" label="Intermitente derecho" />
          <text x="800" y="140" class="cl-clock" text-anchor="middle">{new Date().toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}</text>
          <text x="800" y="172" class={`cl-sub${i?.cruise ? ' green' : ''}`} text-anchor="middle">{i?.cruise ? `Crucero ${num(toUnit(i.cruiseKmh, u))}` : temperature(i?.water)}</text>
          <line x1="654" y1="196" x2="946" y2="196" class="cl-rule" />
          {key && key !== accepted ? <Alert list={list} accept={() => setAccepted(key)} /> : (
            <g>
              <text x="654" y="232" class="cl-title">{page}</text>
              <Screen page={page} s={s} u={u} job={job} />
            </g>
          )}
          <g role="tablist" aria-label="Pantallas del cuadro">
            {PAGES.map((name, n) => (
              <g key={name} role="tab" aria-selected={name === page} class="cl-hit" {...press(() => setPage(name))}>
                <rect x={620 + n * 90} y="500" width="90" height="100" fill="transparent" />
                <rect x={622 + n * 90} y="516" width="86" height={tab} rx={tab / 2} class={`cl-pill${name === page ? ' on' : ''}`} />
                <text x={665 + n * 90} y={523 + tab / 2} class={`cl-pilltxt${name === page ? ' on' : ''}`} text-anchor="middle">{name}</text>
              </g>
            ))}
          </g>

          </g>

          <g transform={at(-883, 818, 1.75)}>
          {lamps.map(([id, on, tone, label], n) => <Lamp key={id} id={id} x={528 + n * 54} y={582} size={38} on={on} tone={tone} label={label} />)}
          </g>
          <text x={tall ? 60 : 110} y={tall ? 1955 : 618} class="cl-odo">{dist(s.odo, u)}</text>
          {i && i.range > 0 && <text x={tall ? 940 : 1490} y={tall ? 1955 : 618} class="cl-odo" text-anchor="end">{dist(i.range, u)}</text>}
        </svg>
      </div>
      {!i && <small class="td-muted">Tu versión del plugin de telemetría no envía los testigos; velocidad y cuentakilómetros sí.</small>}
    </section>
  )
}
