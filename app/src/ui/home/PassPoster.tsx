import { career } from '../../domain/career'
import { countryCodeFromName } from '../../domain/countries'
import { fmtLapTime } from '../../domain/lapTime'
import { CIRCUIT_KIND_LABEL, type Activity, type Circuit, type Vehicle } from '../../domain/types'
import { fmtDate, fmtLength } from '../../lib/format'
import { projectTrace } from '../../lib/trace'
import { Flag } from '../shared/Flag'
import { usePhotoUrl } from '../shared/PhotoThumb'

/** Las tiradas de imprenta. a/b: fondo; slab: placa del nombre; pop: acento; tint: grafiti. */
export const INKS = [
  { a: '#1796b5', b: '#06415a', slab: '#f6c915', pop: '#f6c915', tint: '#02202e', panel: '#101113', text: '#fff' },
  { a: '#46e0cb', b: '#0f8f88', slab: '#15161a', pop: '#fff3a8', tint: '#07302f', panel: '#f4f1e4', text: '#15161a' },
  { a: '#3a2b45', b: '#0d0b11', slab: '#e8e12f', pop: '#a255d6', tint: '#fff', panel: '#101113', text: '#fff' },
]

export const up = (text: string) => text.toLocaleUpperCase('es')

/** Reparte el nombre en hasta tres líneas de largo parecido, para el rótulo. */
export function nameLines(name: string): string[] {
  const words = up(name).split(/(?<=[\s-])/).filter(Boolean)
  const max = Math.max(name.length > 28 ? 3 : name.length > 11 ? 2 : 1, 1)
  const target = name.length / max
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    if (line && lines.length < max - 1 && line.length + w.length / 2 > target) {
      lines.push(line.trim())
      line = ''
    }
    line += w
  }
  lines.push(line.trim())
  return lines
}

/** Encoge el texto solo si no cabe en el ancho dado (estimación: la letra condensada ocupa ~0,5 por tamaño). */
export const fit = (text: string, size: number, width: number) =>
  text.length * size * 0.5 > width ? { textLength: width, lengthAdjust: 'spacingAndGlyphs' as const } : {}

/** La placa del nombre, con goterones. */
export function NameSlab({ lines, ink }: { lines: string[]; ink: (typeof INKS)[number] }) {
  const size = [88, 62, 46][lines.length - 1]
  const plate = 'M16 72 L74 66 L150 74 L262 62 L390 70 L380 118 L392 188 L318 182 L312 214 a6 6 0 0 1 -12 0 L297 184 L190 192 L112 182 L108 204 a5 5 0 0 1 -10 0 L96 184 L8 192 L20 134Z'
  return (
    <g transform="rotate(-4 200 125)">
      <path d={plate} fill="#000" opacity="0.4" transform="translate(7 9)" />
      <path d={plate} fill={ink.slab} />
      {lines.map((text, i) => (
        <text key={i} class="logo" x="200" y={130 - ((lines.length - 1) * size * 0.9) / 2 + i * size * 0.9 + size * 0.35} font-size={size} text-anchor="middle" fill="#fff" stroke="#101113" stroke-width={size / 8} paint-order="stroke" {...fit(text, size, 340)}>
          {text}
        </text>
      ))}
    </g>
  )
}

/** Letra pequeña y código de barras del pie. */
export function FinePrint({ seed }: { seed: string }) {
  return (
    <>
      <text x="14" y="592" font-size="10" fill="#fff" opacity="0.9" letter-spacing="1">PASE DE PILOTO · RACELIFE · INTRANSFERIBLE</text>
      <g transform="translate(318 582)">
        <rect x="-4" y="-2" width="72" height="15" fill="#fff" />
        {Array.from({ length: 24 }, (_, i) => (
          <rect key={i} x={i * 2.7} y="0" width={((seed.charCodeAt(i % seed.length) + i) % 3) * 0.6 + 0.7} height="11" fill="#101113" />
        ))}
      </g>
    </>
  )
}

function Face({ car, uid, x, y }: { car: Vehicle; uid: string; x: number; y: number }) {
  const url = usePhotoUrl(car.photoId)?.url
  const id = `face-${uid}-${car.id}`
  return (
    <g transform={`translate(${x} ${y})`}>
      <clipPath id={id}>
        <circle r="18" />
      </clipPath>
      <circle r="20" fill="#fff" />
      <circle r="18" fill="#15161a" />
      {url ? (
        <image href={url} x="-34" y="-23" width="68" height="46" preserveAspectRatio="xMidYMid slice" clip-path={`url(#${id})`} style={{ filter: 'grayscale(1) contrast(1.7)' }} />
      ) : (
        // casco de piloto: no hay foto del coche
        <g fill="#fff" transform="scale(0.76)">
          <path d="M-15 6 C-17 -9 -6 -17 4 -16 C14 -15 18 -6 17 4 L16 12 L1 12 C-1 7 -4 6 -15 6Z" />
          <path d="M-2 -6 L17 -5 L17 2 L1 2 C-2 1 -3 -3 -2 -6Z" fill="#15161a" />
        </g>
      )}
    </g>
  )
}

/** El cartel impreso que va dentro de la funda: una sola ilustración con los datos reales del circuito. */
export function PassPoster({ circuit, activities, cars }: { circuit: Circuit; activities: Activity[]; cars: Vehicle[] }) {
  const n = [...circuit.id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % INKS.length
  const ink = INKS[n]
  const photo = usePhotoUrl(circuit.imageId)?.url
  const trace = circuit.trace && projectTrace(circuit.trace, 340, 128)
  const code = circuit.countryCode ?? countryCodeFromName(circuit.country)
  const country = circuit.country || (/^[A-Z]{2}$/.test(code ?? '') ? new Intl.DisplayNames('es', { type: 'region' }).of(code!)! : 'Pase')
  const kind = up(CIRCUIT_KIND_LABEL[circuit.kind])
  const lines = nameLines(circuit.name)
  const recent = [...activities].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3)
  const times = activities.flatMap((a) => a.lapTimes ?? [])
  const best = times.length ? fmtLapTime(Math.min(...times)) : '—'
  const xp = `${career(activities).xp} XP`
  const label = `${circuit.name}, ${kind.toLowerCase()}, ${country}. ${activities.length} sesiones, mejor vuelta ${best}, ${xp}.`

  return (
    <div class="poster">
      <svg viewBox="0 0 400 600" role="img" aria-label={label}>
        <defs>
          <radialGradient id={`p-bg-${circuit.id}`} cx="25%" cy="12%" r="105%">
            <stop offset="0" stop-color={ink.a} />
            <stop offset="1" stop-color={ink.b} />
          </radialGradient>
          <pattern id={`p-dots-${circuit.id}`} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
            <circle cx="3" cy="3" r="1.7" fill="#000" opacity="0.22" />
          </pattern>
          {/* motivo repetido: neumáticos lanzados con estela */}
          <pattern id={`p-wheels-${circuit.id}`} width="86" height="52" patternUnits="userSpaceOnUse" patternTransform="rotate(-9)">
            <g fill={ink.tint} opacity="0.55">
              <circle cx="54" cy="22" r="15" />
              <path d="M6 15h34v4H6zM0 23h38v4H0zM12 31h28v4H12z" />
            </g>
            <circle cx="54" cy="22" r="6" fill={ink.a} />
          </pattern>
          <clipPath id={`p-art-${circuit.id}`}>
            <path d="M18 258 L382 246 L376 300 L386 384 L246 378 L30 392 L22 330Z" />
          </clipPath>
        </defs>

        <rect width="400" height="600" fill={`url(#p-bg-${circuit.id})`} />
        {n === 0 && (
          <g fill={ink.tint} opacity="0.38" transform="rotate(-12 200 300)">
            {Array.from({ length: 9 }, (_, i) => (
              <text key={i} class="tag" x={-80 + (i % 3) * 34} y={90 + i * 62} font-size="58">
                {`${up(circuit.name)} ★ ${up(circuit.name)}`}
              </text>
            ))}
          </g>
        )}
        {n === 1 && <rect y="150" width="400" height="320" fill={`url(#p-wheels-${circuit.id})`} />}
        {n === 2 && (
          <g transform="rotate(-5 200 300)">
            {Array.from({ length: 26 }, (_, i) => (
              <rect key={i} x={((i * 97) % 260) - 60} y={i * 24} width={150 + ((i * 53) % 260)} height={3 + ((i * 7) % 10)} fill={['#a255d6', '#e8e12f', '#e9e4f0', '#6a2f93'][i % 4]} opacity="0.75" />
            ))}
          </g>
        )}
        <rect width="400" height="600" fill={`url(#p-dots-${circuit.id})`} />

        {/* salpicadura detrás del rótulo */}
        <g fill={ink.pop} opacity="0.85">
          <circle cx="352" cy="52" r="26" />
          <circle cx="384" cy="86" r="9" />
          <circle cx="322" cy="26" r="6" />
          <circle cx="28" cy="206" r="12" />
          <circle cx="50" cy="230" r="5" />
          <path d="M347 70h9v66a4.5 4.5 0 0 1-9 0z" />
        </g>

        {/* país */}
        <g transform="rotate(-3 90 40)">
          <rect x="14" y="20" width="196" height="38" fill="#101113" />
          <text x="62" y="49" font-size="27" fill="#fff" {...fit(up(country), 27, 138)}>{up(country)}</text>
        </g>

        <NameSlab lines={lines} ink={ink} />

        {/* tipo, en grande y cruzando la placa */}
        <g transform="rotate(-6 262 220)">
          <path d="M150 196 L388 192 L374 220 L392 246 L152 248 L166 222Z" fill="#101113" />
          <text class="logo" x="270" y="237" font-size="46" text-anchor="middle" fill={ink.pop} {...fit(kind, 46, 196)}>{kind}</text>
          <path d="M148 186l18 18m0-18l-18 18" stroke="#fff" stroke-width="7" />
        </g>

        {/* la ilustración: tu foto, el trazado o una bandera */}
        <path d="M18 258 L382 246 L376 300 L386 384 L246 378 L30 392 L22 330Z" fill="#fff" stroke="#fff" stroke-width="9" stroke-linejoin="round" />
        <g clip-path={`url(#p-art-${circuit.id})`}>
          <rect x="0" y="240" width="400" height="160" fill="#101113" />
          {photo ? (
            <image href={photo} x="0" y="240" width="400" height="158" preserveAspectRatio="xMidYMid slice" style={{ filter: 'contrast(1.2) saturate(1.25)' }} />
          ) : trace ? (
            <g transform="translate(30 256)">
              <path d={trace.d} fill="none" stroke={ink.pop} stroke-width="11" stroke-linejoin="round" opacity="0.5" transform="translate(4 5)" />
              <path d={trace.d} fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="round" />
              <circle cx={trace.start[0]} cy={trace.start[1]} r="8" fill={ink.slab === '#15161a' ? ink.a : ink.slab} />
            </g>
          ) : (
            <g transform="translate(10 250) skewX(-14)">
              {Array.from({ length: 48 }, (_, i) => (
                <rect key={i} x={(i % 12) * 38} y={Math.floor(i / 12) * 38 + Math.sin(i % 12) * 9} width="38" height="38" fill={(i + Math.floor(i / 12)) % 2 ? '#fff' : '#101113'} />
              ))}
            </g>
          )}
        </g>

        {/* tus coches, como los pilotos invitados */}
        {cars.map((car, i) => (
          <Face key={car.id} car={car} uid={circuit.id} x={44 + i * 14} y={416 + i * 40} />
        ))}
        <g transform="rotate(-2 200 430)">
          <rect x={cars.length ? 90 : 20} y="394" width="168" height="20" fill="#fff" />
          <text x={cars.length ? 96 : 26} y="410" font-size="17" fill="#101113">MEJOR TIEMPO CON</text>
          {cars.length ? (
            cars.map((c, i) => {
              const model = up(c.model)
              const msz = Math.min(34, 290 / (model.length * 0.5))
              return (
                <g key={c.id} stroke-linejoin="round" paint-order="stroke" fill="#fff" stroke="#101113">
                  <text class="hand" x="90" y={433 + i * 52} font-size="16" stroke-width="4" fill="#ffd60a">{up(c.make)}</text>
                  <text class="logo" x="90" y={464 + i * 52} font-size={msz} stroke-width={msz / 5}>{model}</text>
                </g>
              )
            })
          ) : (
            <text class="logo" x="20" y="450" font-size="30" fill="#fff" stroke="#101113" stroke-width="6" paint-order="stroke">AÚN NINGUNO</text>
          )}
        </g>

        {/* sesiones */}
        <g transform="rotate(-1.2 100 530)">
          <rect x="14" y="484" width="186" height="92" fill={ink.panel} />
          <text class="logo" x="24" y="522" font-size="36" fill={ink.text} {...fit('SESIONES', 36, 130)}>SESIONES</text>
          <text x="190" y="524" font-size="27" fill={ink.text} text-anchor="end">{activities.length}</text>
          {recent.map((a, i) => (
            <g key={a.id} fill={ink.text} font-size="15">
              <text x="24" y={542 + i * 15}>{fmtDate(a.date)}</text>
              <text x="190" y={542 + i * 15} text-anchor="end">{a.lapTimes?.length || a.laps ? `${a.lapTimes?.length || a.laps} ${(a.lapTimes?.length || a.laps) === 1 ? 'VUELTA' : 'VUELTAS'}` : `${a.distanceKm ?? 0} KM`}</text>
            </g>
          ))}
          {!recent.length && <text x="24" y="546" font-size="17" fill={ink.text}>SIN ESTRENAR</text>}
        </g>

        {/* mejor vuelta, en cinta escrita a mano */}
        <g transform="rotate(-4 296 497)">
          <path d="M210 484 L384 482 L378 492 L386 501 L380 511 L212 513 L218 502 L208 495Z" fill="#f2da4e" />
          <text class="hand" x="297" y="504" font-size="18" text-anchor="middle" fill="#1d1604" textLength="150" lengthAdjust="spacingAndGlyphs">MEJOR: {best}</text>
        </g>
        <g transform="rotate(1 296 546)">
          <rect x="210" y="518" width="176" height="58" fill="#101113" />
          <text x="376" y="534" font-size="14" fill="#fff" text-anchor="end">LONGITUD: {fmtLength(circuit.lengthKm)}</text>
          <text class="logo" x="376" y="570" font-size="40" fill="#fff" text-anchor="end" {...fit(xp, 40, 156)}>{xp}</text>
        </g>

        <FinePrint seed={circuit.id} />
      </svg>
      <span class="poster-flag"><Flag code={code} /></span>
    </div>
  )
}

/** El nombre como logotipo de patrocinador (Superdry / DC): letra gruesa blanca con contorno negro, inclinada, y un subrayado de color. */
export function StickerName({ lines, cx, cy, width, maxSize, accent, tilt = -3 }: { lines: string[]; cx: number; cy: number; width: number; maxSize: number; accent: string; tilt?: number }) {
  const longest = Math.max(...lines.map((l) => l.length))
  const size = Math.min([maxSize, maxSize * 0.64, maxSize * 0.46][lines.length - 1], width / (longest * 0.5))
  const row = size * 0.9
  const top = cy - ((lines.length - 1) * row) / 2
  const base = top + (lines.length - 1) * row + size * 0.36
  return (
    <g transform={`rotate(${tilt} ${cx} ${cy}) translate(${cx} ${cy}) skewX(-8) translate(${-cx} ${-cy})`}>
      {lines.map((text, i) => {
        const y = top + i * row + size * 0.36
        const t = { class: 'logo', 'font-size': size, 'text-anchor': 'middle', 'stroke-linejoin': 'round', 'paint-order': 'stroke', ...fit(text, size, width) } as const
        return (
          <g key={i}>
            <text {...t} x={cx + size * 0.05} y={y + size * 0.08} fill="#000" stroke="#000" stroke-width={size * 0.34} opacity="0.45">{text}</text>
            <text {...t} x={cx} y={y} fill="#fff" stroke="#101113" stroke-width={size * 0.3}>{text}</text>
            <text {...t} x={cx} y={y} fill="#fff" stroke="#fff" stroke-width="0">{text}</text>
          </g>
        )
      })}
      {/* subrayado de color con la punta en flecha, como en los logos de las referencias */}
      <path d={`M${cx - width * 0.46} ${base + 8} H${cx + width * 0.4} l${size * 0.12} ${size * 0.07} l${-size * 0.12} ${size * 0.07} H${cx - width * 0.46}Z`} fill={accent} stroke="#101113" stroke-width="3.5" stroke-linejoin="round" />
    </g>
  )
}
