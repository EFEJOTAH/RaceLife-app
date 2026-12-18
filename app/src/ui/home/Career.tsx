import { useRef } from 'preact/hooks'
import { career, highlights } from '../../domain/career'
import { fmtLapTime } from '../../domain/lapTime'
import { streakStats } from '../../domain/streaks'
import { TYPE_LABEL, type Activity, type Circuit, type LapTrace, type Vehicle, type VehicleType } from '../../domain/types'
import { fmtHours, fmtKm } from '../../lib/format'
import { logoFile } from '../garage/BrandLogo'
import { iso } from './HomeDash'
import { LevelSticker } from './Lettering'
import { FinePrint, fit, INKS, nameLines, StickerName, up } from './PassPoster'
import { usePhotoUrl } from '../shared/PhotoThumb'
import { usePlasticTilt } from './usePlasticTilt'
import { ProfileBadge, useProfile } from './ProfileCard'

const n = (x: number) => x.toLocaleString('es-ES')

export interface MainCar {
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
  car?: MainCar
  type: VehicleType
}

/** La misma tirada azul y amarilla de los pases de circuitos. */
const INK = INKS[0]
/** La ventana recortada de la foto del coche. */
const ART = 'M20 258 L480 246 L472 330 L486 446 L300 438 L26 458 L18 350Z'

/** Tu gira: un único pase colgado, dibujado como un solo cartel. Encima van las zonas que se pueden tocar. */
export function Career({ activities, circuits, traces, car, type }: Props) {
  const c = career(activities)
  const top = highlights(activities, traces)
  const profile = useProfile()
  const name = profile?.name || 'Piloto'
  const lines = nameLines(name)
    const circuitName = (id?: string) => circuits.find((x) => x.id === id)?.name
  const best = top.best ? fmtLapTime(top.best.ms) : '—'
  const bestAt = circuitName(top.best?.circuitId)
  const speed = top.topKmh ? `${top.topKmh} KM/H` : '—'
  const favourite = up(circuitName(top.favouriteId) ?? '—')
  const next = `NIVEL ${c.level + 1} EN ${n(c.toNext)} XP`
  const xp = `${n(c.xp)} XP`
  const streak = streakStats(activities, iso(new Date())).currentStreak
  const stats = [
    ['DISTANCIA', fmtKm(c.stats.km)],
    ['AL VOLANTE', fmtHours(c.stats.min / 60)],
    ['VUELTAS', n(c.stats.laps)],
    ['CIRCUITOS', n(c.stats.circuits)],
    ['RACHA', `${streak} ${streak === 1 ? 'DÍA' : 'DÍAS'}`],
  ]

  const v = car?.vehicle
  const photo = usePhotoUrl(v?.photoId)
  const file = v && logoFile(v.make)
  const logo = file && `${import.meta.env.BASE_URL}logos/${file}`
  const empty = `Sin coches ${TYPE_LABEL[type].toLowerCase()}es`
  const kind = v ? up(`${v.make}${v.year ? ` · ${v.year}` : ''}`) : up(empty)
  const model = up(v?.model ?? 'Sin coche')
  const specs = [
    ['POTENCIA', v?.powerHp ? `${v.powerHp} CV` : '—'],
    ['DISTANCIA', car ? fmtKm(car.km) : '—'],
    [up(car?.countLabel ?? 'Vueltas'), car ? n(car.count) : '—'],
    ['VEL. MÁX.', car?.topKmh ? `${car.topKmh} KM/H` : '—'],
  ]

  const list = (rows: string[][]) => rows.map(([k, value]) => `${k.toLowerCase()} ${value}`).join(', ')
  const label = `Pase de ${name}, licencia ${c.licence}, nivel ${c.level}. ${next}, total ${xp}. Mejor vuelta ${best}, velocidad máxima ${speed}, circuito favorito ${favourite}.`
  const carLabel = v ? `Ver ${v.make} ${v.model} en el garaje, tu coche más usado: ${list(specs)}` : `${empty}: ir al garaje`

  const xpRef = useRef<HTMLElement>(null)
  usePlasticTilt(xpRef, '')

  return (
    <section ref={xpRef} class="xp" aria-label="Tu gira">
      <div class="pass big-pass">
        <span class="pass-strap left" aria-hidden="true">{'RACELIFE · '.repeat(4)}</span>
        <span class="pass-strap right" aria-hidden="true">{'RACELIFE · '.repeat(4)}</span>
        <span class="pass-clip" aria-hidden="true">
          <canvas class="clip-3d" />
        </span>
        <div class="pass-sleeve">
          <span class="pass-band" aria-hidden="true"><span>Acceso</span><span>Paddock</span></span>
            <div class="poster">
            <svg viewBox="0 0 500 760" role="img" aria-label={label}>
              <defs>
                <radialGradient id="me-bg" cx="25%" cy="12%" r="105%">
                  <stop offset="0" stop-color={INK.a} />
                  <stop offset="1" stop-color={INK.b} />
                </radialGradient>
                <pattern id="me-dots" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
                  <circle cx="3" cy="3" r="1.7" fill="#000" opacity="0.22" />
                </pattern>
                <clipPath id="me-art">
                  <path d={ART} />
                </clipPath>
              </defs>
              <rect width="500" height="760" fill="url(#me-bg)" />
              {/* pared de firmas a rotulador con tu nombre, como el cartel de grafiti de DiRT 2 */}
              <g transform="rotate(-9 250 380)">
                {Array.from({ length: 13 }, (_, i) => (
                  <text key={i} class="hand" x={-60 + ((i * 97) % 340)} y={56 + i * 60} font-size={64 + ((i * 19) % 50)} fill={['#02202e', '#fff', '#f6c915', 'var(--pink)'][i % 4]} opacity={i % 4 === 1 ? 0.42 : 0.78} transform={`rotate(${((i * 31) % 18) - 9} 250 ${56 + i * 60})`}>{up(name)}</text>
                ))}
              </g>
              <rect width="500" height="760" fill="url(#me-dots)" />
              <g fill={INK.pop} opacity="0.85">
                <circle cx="364" cy="22" r="17" />
                <circle cx="346" cy="48" r="5" />
                <circle cx="22" cy="560" r="12" />
                <circle cx="486" cy="236" r="9" />
              </g>

              {/* acreditación: tu foto (el botón de encima la rellena) junto a tu nombre y tu nivel */}
              <g transform="rotate(-4 94 108)">
                <rect x="24" y="28" width="152" height="172" fill="#000" opacity="0.35" />
                <rect x="18" y="22" width="152" height="172" fill="#fff" />
                <rect x="26" y="30" width="136" height="156" fill="#101113" />
              </g>
              <g transform="rotate(-3 276 98)">
                <rect x="184" y="80" width="186" height="34" fill="#101113" />
                <text x="196" y="106" font-size="23" fill="#fff" {...fit(`LICENCIA ${up(c.licence)}`, 23, 162)}>LICENCIA {up(c.licence)}</text>
              </g>
              <StickerName lines={lines} cx={338} cy={158} width={290} maxSize={78} accent="#ffd60a" />
              <LevelSticker level={c.level} x={408} y={0} width={80} height={83} />
              <g transform="rotate(-5 448 90)">
                <rect x="418" y="82" width="60" height="15" fill="#101113" />
                <text class="logo" x="448" y="94" font-size="12" fill="#fff" text-anchor="middle" letter-spacing="2">NIVEL</text>
              </g>
              <g transform="rotate(-1 250 227)">
                <rect x="14" y="213" width="472" height="27" fill="#e4ddca" />
                <rect x="14" y="213" width={472 * c.progress} height="27" fill="var(--lime)" />
                <text class="logo" x="250" y="234" font-size="21" fill="#101113" text-anchor="middle">{next}</text>
              </g>

              {/* tu coche más usado: la ilustración del pase */}
              <path d={ART} fill="#fff" stroke="#fff" stroke-width="9" stroke-linejoin="round" />
              <g clip-path="url(#me-art)">
                <rect x="0" y="240" width="500" height="224" fill="#101113" />
                {photo ? (
                  <image href={photo.url} x={photo.cut ? 24 : 0} y={photo.cut ? 266 : 240} width={photo.cut ? 452 : 500} height={photo.cut ? 176 : 224} preserveAspectRatio={photo.cut ? 'xMidYMid meet' : 'xMidYMid slice'} />
                ) : logo ? (
                  <image href={logo} x="262" y="318" width="170" height="116" opacity="0.95" />
                ) : (
                  <g transform="translate(10 248) skewX(-14)">
                    {Array.from({ length: 90 }, (_, i) => (
                      <rect key={i} x={(i % 15) * 38} y={Math.floor(i / 15) * 38} width="38" height="38" fill={(i + Math.floor(i / 15)) % 2 ? '#fff' : '#101113'} />
                    ))}
                  </g>
                )}
              </g>
              <g transform="rotate(-4 118 275)">
                <rect x="28" y="260" width="182" height="30" fill="var(--pink)" />
                <text class="logo" x="119" y="282" font-size="20" fill="#fff" text-anchor="middle" {...fit(v ? 'COCHE MÁS USADO' : 'TU GARAJE', 20, 164)}>{v ? 'COCHE MÁS USADO' : 'TU GARAJE'}</text>
              </g>
              {logo && photo && (
                <g transform="translate(448 420) rotate(7)">
                  <circle r="30" fill="#fff" />
                  <circle r="26" fill="#101113" />
                  <image href={logo} x="-19" y="-19" width="38" height="38" />
                </g>
              )}
              <g transform="rotate(-5 140 420)">
                <path d="M14 405 L282 401 L270 420 L284 436 L16 438 L28 422Z" fill="#101113" />
                <text class="logo" x="148" y="431" font-size="28" fill={INK.pop} text-anchor="middle" {...fit(kind, 28, 232)}>{kind}</text>
              </g>
              <g transform="rotate(-3 170 470)">
                <text class="logo" x="18" y="488" font-size="58" fill="#fff" stroke="#101113" stroke-width="9" paint-order="stroke" {...fit(model, 58, 460)}>{model}</text>
              </g>

              {specs.map(([k, value], i) => {
                const dark = i % 2 === 1
                return (
                  <g key={k} transform={`translate(${14 + i * 119} 508) rotate(${dark ? 1.4 : -1.4} 57 28)`}>
                    <rect width="115" height="56" fill={dark ? '#101113' : '#f4f1e4'} />
                    <text x="8" y="18" font-size="14" fill={dark ? '#fff' : '#15161a'}>{k}</text>
                    <text class="logo" x="107" y="47" font-size="28" text-anchor="end" fill={dark ? '#fff' : '#15161a'} {...fit(value, 28, 99)}>{value}</text>
                  </g>
                )
              })}

              {/* tus estadísticas, como la lista de sesiones de los pases */}
              <g transform="rotate(-1.2 132 649)">
                <rect x="14" y="576" width="236" height="146" fill="#101113" />
                <text class="logo" x="26" y="607" font-size="31" fill={INK.pop} {...fit('ESTADÍSTICAS', 31, 212)}>ESTADÍSTICAS</text>
                {stats.map(([k, value], i) => (
                  <g key={k} fill="#fff" font-size="18">
                    <text x="26" y={630 + i * 21}>{k}</text>
                    <text class="logo" x="238" y={630 + i * 21} text-anchor="end">{value}</text>
                  </g>
                ))}
              </g>

              {/* tus récords */}
              <g transform="rotate(-3 374 595)">
                <path d="M264 578 L486 575 L478 588 L488 599 L480 614 L266 617 L274 601 L262 592Z" fill="#f2da4e" />
                <text class="hand" x="375" y="605" font-size="23" text-anchor="middle" fill="#1d1604" {...fit(`MEJOR: ${best}`, 23, 200)}>MEJOR: {best}</text>
              </g>
              {bestAt && <text x="480" y="632" font-size="14" fill="#fff" text-anchor="end" {...fit(up(bestAt), 14, 210)}>EN {up(bestAt)}</text>}
              <g transform="rotate(1.6 374 653)">
                <rect x="264" y="639" width="220" height="29" fill="#fff" />
                <text x="374" y="660" font-size="19" text-anchor="middle" fill="#101113" {...fit(`VEL. MÁX: ${speed}`, 19, 204)}>VEL. MÁX: {speed}</text>
              </g>
              <g transform="rotate(0.8 374 699)">
                <rect x="262" y="674" width="224" height="50" fill="#101113" />
                <text x="476" y="690" font-size="13" fill="#fff" text-anchor="end" {...fit(`FAVORITO: ${favourite}`, 13, 206)}>FAVORITO: {favourite}</text>
                <text class="logo" x="476" y="718" font-size="30" fill="#fff" text-anchor="end" {...fit(xp, 30, 200)}>{xp}</text>
              </g>
              <g transform="translate(48 154)">
                <FinePrint seed={name} />
              </g>
            </svg>
            <a class="pass-hot car" href="#/garaje" aria-label={carLabel} />
            <a class="pass-hot stats" href="#/estadisticas" aria-label={`Ver todas las estadísticas: ${list(stats)}`} />
            {profile && <ProfileBadge profile={profile} />}
          </div>
          <canvas class="pass-gloss" aria-hidden="true" />
        </div>
      </div>
    </section>
  )
}
