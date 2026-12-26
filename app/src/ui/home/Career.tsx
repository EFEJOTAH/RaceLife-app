import { useRef } from 'preact/hooks'
import { career, highlights } from '../../domain/career'
import { fmtLapTime } from '../../domain/lapTime'
import type { Result } from '../../domain/results'
import { streakStats } from '../../domain/streaks'
import { TYPE_LABEL, type Activity, type Circuit, type LapTrace, type Vehicle, type VehicleType } from '../../domain/types'
import { fmtHours, fmtKm, isoDay } from '../../lib/format'
import { logoFile } from '../garage/BrandLogo'
import { LevelSeal } from './Lettering'
import { nameLines, shortCircuit, size, StickerName, up } from './posterParts'
import { usePhotoUrl } from '../shared/PhotoThumb'
import { usePlasticTilt } from './usePlasticTilt'
import { ProfileBadge, useProfile } from './ProfileCard'

const ART = `${import.meta.env.BASE_URL}art/pass/`
const n = (x: number) => x.toLocaleString('es-ES')

interface MainCar {
  vehicle: Vehicle
  km: number
  /** «Vueltas» o, en un coche de rally, «Etapas» */
  countLabel: string
  count: number
  topKmh?: number
}

interface Props {
  activities: Activity[]
  circuits: Circuit[]
  traces: LapTrace[]
  results: Result[]
  car?: MainCar
  type: VehicleType
}

/** Tu gira: un único pase colgado, dibujado como un solo cartel. Encima van las zonas que se pueden tocar. */
export function Career({ activities, circuits, traces, results, car, type }: Props) {
  const c = career(activities, results)
  const top = highlights(activities, traces)
  const profile = useProfile()
  const name = profile?.name || 'Piloto'
  const lines = nameLines(name)
  const circuitName = (id?: string) => circuits.find((x) => x.id === id)?.name
  const best = top.best ? fmtLapTime(top.best.ms) : '—'
  const bestAt = circuitName(top.best?.circuitId)
  const speed = top.topKmh ? `${top.topKmh} km/h` : '—'
  const favourite = circuitName(top.favouriteId) ?? '—'
  const places = [
    ['Circuito', bestAt && shortCircuit(bestAt)],
    ['Favorito', top.favouriteId && shortCircuit(favourite)],
  ].filter((r): r is [string, string] => !!r[1])
  const next = `Nivel ${c.level + 1} en ${n(c.toNext)} XP`
  const xp = `${n(c.xp)} XP`
  const streak = streakStats(activities, isoDay()).currentStreak
  const stats = [
    ['Distancia', fmtKm(c.stats.km)],
    ['Al volante', fmtHours(c.stats.min / 60)],
    ['Vueltas', n(c.stats.laps)],
    ['Circuitos', n(c.stats.circuits)],
    ['Racha', `${streak} ${streak === 1 ? 'día' : 'días'}`],
    ...(top.topKmh ? [['Vel. máxima', speed]] : []),
  ]

  const v = car?.vehicle
  const photo = usePhotoUrl(v?.photoId)
  const file = v && logoFile(v.make)
  const logo = file && `${import.meta.env.BASE_URL}logos/${file}`
  const empty = `Sin coches ${TYPE_LABEL[type].toLowerCase()}es`
  const kind = v ? `${v.make}${v.year ? `, ${v.year}` : ''}` : empty
  const model = up(v?.model ?? 'Sin coche')
  const specs = [
    ['Potencia', v?.powerHp && `${v.powerHp} CV`],
    ['Distancia', car && fmtKm(car.km)],
    [car?.countLabel ?? 'Vueltas', car && n(car.count)],
    ['Vel. máx.', car?.topKmh && `${car.topKmh} km/h`],
  ].filter((s): s is [string, string] => !!s[1]) // solo lo que se sabe de este coche
  const cell = 452 / specs.length

  const list = (rows: string[][]) => rows.map(([k, value]) => `${k.toLowerCase()} ${value}`).join(', ')
  const label = `Pase de ${name}, licencia ${c.licence.name}, nivel ${c.level}. ${next}, total ${xp}. Mejor vuelta ${best}, velocidad máxima ${speed}, circuito favorito ${favourite}.`
  const carLabel = v ? `Ver ${v.make} ${v.model} en el garaje, tu coche más usado: ${list(specs)}` : `${empty}: ir al garaje`

  const xpRef = useRef<HTMLElement>(null)
  usePlasticTilt(xpRef)

  return (
    <section ref={xpRef} class="xp" aria-label="Tu gira">
      <div class="pass big-pass">
        <div class="pass-sleeve">
          <div class="poster">
            <svg viewBox="0 0 500 760" role="img" aria-label={label}>
              {/* la pintura del cartel sale de scripts/render-pass.cjs */}
              <image href={`${ART}print.webp`} width="500" height="760" preserveAspectRatio="none" />

              {/* acreditación: tu foto (el botón de encima la rellena), nombre, licencia y experiencia */}
              <g transform="rotate(-3 85 97)">
                <rect x="27" y="30" width="122" height="142" fill="#000" opacity="0.45" />
                <rect x="24" y="26" width="122" height="142" fill="#f7f4ea" />
              </g>
              <StickerName lines={lines} cx={318} cy={62} width={306} maxSize={74} />
              <text x="172" y="123" font-size="19" fill="#fff">Licencia <tspan class="bold" fill="#f6c915">{c.licence.name}</tspan></text>
              <g transform="translate(174 132) skewX(-18)">
                <rect width="302" height="12" fill="#04222f" opacity="0.8" />
                <rect width={302 * c.progress} height="12" fill="var(--lime)" />
                {Array.from({ length: 9 }, (_, i) => <rect key={i} x={(i + 1) * 30.2 - 1} width="2" height="12" fill="#04222f" />)}
              </g>
              <text x="172" y="164" font-size="17" class="bold" fill="#fff">{next}</text>
              <text x="474" y="164" font-size="17" class="soft" text-anchor="end">{xp}</text>

              {/* tu coche más usado, sobre la pintura */}
              {photo ? photo.cut ? (
                <image class="ride" href={photo.url} x="-30" y="198" width="560" height="280" preserveAspectRatio="xMidYMid meet" />
              ) : (
                <g transform="rotate(-1.5 250 350)">
                  <rect x="34" y="236" width="440" height="232" fill="#000" opacity="0.45" />
                  <rect x="30" y="230" width="440" height="232" fill="#f7f4ea" />
                  <image href={photo.url} x="38" y="238" width="424" height="216" preserveAspectRatio="xMidYMid slice" />
                </g>
              ) : logo && <image class="ride" href={logo} x="135" y="246" width="230" height="210" />}
              {v && (
                <g transform="rotate(-4 140 210)">
                  <text class="hand" x="28" y="219" font-size="25" fill="#fff" stroke="#06222e" stroke-width="5" stroke-linejoin="round" paint-order="stroke">Tu coche más usado</text>
                  {['#06222e', '#fff'].map((ink, i) => <path key={ink} d="M286 213c22 0 36 9 38 31m-11-9 11 11 10-13" fill="none" stroke={ink} stroke-width={i ? 4 : 9} stroke-linecap="round" stroke-linejoin="round" />)}
                </g>
              )}

              <image href={`${ART}stroke.webp`} y="440" width="500" height="200" />
              <text x="27" y="509" font-size="19" class="bold" fill="#f6c915">{kind}</text>
              <text class="logo" x="25" y="549" font-size={size(model, 45, logo && photo ? 388 : 448)} fill="#fff">{model}</text>
              {logo && photo && <image href={logo} x="424" y="494" width="50" height="58" />}
              {specs.map(([k, value], i) => (
                <g key={k} transform={`translate(${26 + i * cell} 0)`}>
                  {i > 0 && <rect x="-12" y="562" width="1.5" height="36" fill="#fff" opacity="0.3" />}
                  <text class="soft" y="574" font-size="14.5">{k}</text>
                  <text class="bold" y="597" font-size={size(value, 23, cell - 22, 0.52)} fill="#fff">{value}</text>
                </g>
              ))}

              {/* la hoja de servicio: tu mejor vuelta y tus números */}
              <g fill="#17191b">
                <text x="27" y="639" font-size="15" class="faint">Mejor vuelta</text>
                <g transform="translate(0 2) rotate(-1.4 120 671)">
                  <path d="M24 655l5-2-4-4 5-3-3-4L214 641l-3 6 5 4-4 5 5 5-4 5 3 6-3 5 2 6L28 692l3-5-6-4 5-6-5-5 4-6-5-5Z" fill="#f6c915" />
                  <text class="hand" x="120" y="679" font-size={size(best, 34, 176, 0.58)} text-anchor="middle">{best}</text>
                </g>
                {places.map(([k, value], i) => (
                  <g key={k} transform={`translate(27 ${714 + i * 25})`}>
                    <text class="faint" font-size="16">{k}</text>
                    <text class="bold" x="188" font-size={size(value, 17, 182 - k.length * 8, 0.48)} text-anchor="end">{value}</text>
                  </g>
                ))}
                <rect x="235" y="634" width="1.5" height="108" opacity="0.22" />
                {stats.map(([k, value], i) => (
                  <g key={k} transform={`translate(${254 + (i % 2) * 118} ${643 + Math.floor(i / 2) * 39})`}>
                    <text class="faint" font-size="15">{k}</text>
                    <text class="bold" y="20" font-size={size(value, 22, 106, 0.52)}>{value}</text>
                  </g>
                ))}
              </g>
            </svg>
            <LevelSeal level={c.level} />
            <a class="pass-hot level" href="#/estadisticas/piloto" aria-label={`Ver tu nivel y tus especialidades: licencia ${c.licence.name}, nivel ${c.level}`} />
            <a class="pass-hot car" href="#/garaje" aria-label={carLabel} />
            <a class="pass-hot stats" href="#/estadisticas" aria-label={`Ver todas las estadísticas: ${list(stats)}`} />
            {profile && <ProfileBadge profile={profile} />}
          </div>
          <img class="pass-holder" src={`${ART}holder.webp`} alt="" />
        </div>
        <img class="pass-hanger" src={`${ART}hanger.webp`} alt="" />
      </div>
    </section>
  )
}
