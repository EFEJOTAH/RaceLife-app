import { useEffect, useRef } from 'preact/hooks'
import { categoryLabel } from '../../domain/taxonomy'
import type { Vehicle } from '../../domain/types'
import { logoFile } from './BrandLogo'
import { usePhotoUrl } from '../shared/PhotoThumb'

/** Ganchos por balda en el móvil y en el PC: se rellenan hasta un múltiplo de ambos usando CSS. */
const PER_SHELF = 5
const LEATHERS = 6
/** Piezas renderizadas por scripts/render-garage-art.py, en las coordenadas del viewBox del llavero. */
const art = (name: string) => `${import.meta.env.BASE_URL}art/garage/${name}.webp`
/**
 * Familias de llave por marca y época: fotos reales recortadas. Las de marca salen de tiendas de llaves y anuncios (scripts/keys/, con su origen);
 * las genéricas de siempre (transponder, jdm, flip-euro, smart, merc-chrome) de Wikimedia Commons (scripts/cut_keys.py). La marca va marcada en el cuero del llavero.
 */
export const KEY_FAMILIES = [
  'classic', 'oldblack', 'transponder', 'jdm', 'flip-euro', 'smart', 'card',
  'porsche-classic', 'porsche-flip', 'porsche-body', 'ferrari-old', 'ferrari-red', 'ferrari', 'lambo-flip', 'hex',
  'bmw-classic', 'bmw-diamond', 'bmw-smart', 'bmw-display', 'mini', 'merc-classic', 'merc-switch', 'merc-chrome', 'merc-black',
  'flip-vag', 'vw-mqb', 'skoda', 'seat', 'cupra', 'audi-flip', 'audi-smart', 'audi-new', 'bentley',
  'toyota', 'nissan-old', 'nissan', 'subaru', 'mazda', 'hyundai', 'kia',
  'ford-oval', 'ford-flip', 'ford-smart', 'peugeot', 'citroen', 'fiat', 'alfa', 'lancia',
  'tesla', 'mclaren', 'chevrolet', 'dodge', 'volvo', 'jaguar', 'maserati', 'pit-tag',
] as const
export type KeyFamily = (typeof KEY_FAMILIES)[number]

/**
 * Cómo cuelga cada llave, todas como la Porsche: por debajo de la anilla y unidas a ella. [x, y] es donde descansa el alambre
 * (px de la foto, lienzo 432x1080), luego el ángulo (grados) al que la deja su peso y cómo se une:
 * 0 por su propia argolla, 1 por la argolla cromada de la Porsche puesta en el canto de arriba, 2 por una anilla pequeña que pasa por el agujero de la cabeza.
 * Sale de scripts/keys/hang.py, que también abre los agujeros que la foto traía rellenos.
 */
const HANG: Record<KeyFamily, [number, number, number, number]> = {
  'alfa': [218, 43, 0, 1],
  'audi-flip': [220, 46, 0, 1],
  'audi-new': [204, 90, 0, 2],  // abierto, girada: cuelga de la ranura
  'audi-smart': [213, 45, 0, 1],
  'bentley': [218, 69, 0, 2],  // abierto
  'bmw-classic': [216, 60, -1, 2],  // abierto
  'bmw-diamond': [218, 101, -1, 2],  // abierto
  'bmw-display': [212, 62, 0, 1],
  'bmw-smart': [216, 41, 0, 1],
  'card': [216, 41, 0, 1],
  'chevrolet': [219, 50, 0, 1],
  'citroen': [219, 53, 0, 1],
  'classic': [212, 100, 1, 2],  // abierto
  'cupra': [218, 46, 0, 1],
  'dodge': [215, 44, 0, 1],
  'ferrari-old': [175, 98, 0, 2],  // abierto, sin la anilla que traía la foto
  'ferrari-red': [220, 60, 0, 1],
  'ferrari': [215, 64, 0, 1],
  'fiat': [214, 42, 0, 1],
  'flip-euro': [265, 64, 0, 1],
  'flip-vag': [215, 43, 0, 1],
  'ford-flip': [219, 49, 0, 1],
  'ford-oval': [192, 106, 10, 2],  // abierto
  'ford-smart': [215, 42, 0, 1],
  'hex': [211, 42, 0, 1],
  'hyundai': [212, 49, 0, 1],
  'jaguar': [214, 44, 0, 1],
  'jdm': [224, 27, 0, 1],
  'kia': [212, 42, 0, 1],
  'lambo-flip': [222, 45, 0, 1],
  'lancia': [217, 42, 0, 1],
  'maserati': [215, 42, 0, 1],
  'mazda': [216, 43, 0, 1],
  'mclaren': [213, 42, 0, 1],
  'merc-black': [218, 43, 0, 1],
  'merc-chrome': [166, -3, 0, 1],
  'merc-classic': [218, 125, -2, 2],  // abierto
  'merc-switch': [209, 44, 0, 1],
  'mini': [216, 41, 0, 1],
  'nissan-old': [215, 98, 0, 2],  // abierto
  'nissan': [215, 42, 0, 1],
  'oldblack': [215, 111, 0, 2],  // abierto
  'peugeot': [218, 60, 0, 1],
  'porsche-body': [216, 113, 0, 0],
  'porsche-classic': [216, 41, 0, 1],
  'porsche-flip': [218, 49, 0, 1],
  'seat': [213, 45, 0, 1],
  'skoda': [232, 92, 0, 2],  // abierto, girada: cuelga de la ranura
  'smart': [265, 64, 0, 1],
  'subaru': [200, 114, 6, 2],
  'pit-tag': [216, 98, 0, 2],  // etiqueta de boxes de los coches de carreras: no llevan llave
  'tesla': [214, 47, 0, 1],
  'toyota': [217, 88, 0, 2],  // abierto
  'transponder': [224, 27, 0, 1],
  'volvo': [208, 58, 0, 1],
  'vw-mqb': [213, 45, 0, 1],
}

const ASIA = ['toyota', 'lexus', 'honda', 'acura', 'nissan', 'infiniti', 'datsun', 'mazda', 'subaru', 'mitsubishi', 'suzuki', 'daihatsu', 'isuzu', 'hyundai', 'kia', 'genesis']
const EURO = ['peugeot', 'citroen', 'ds', 'fiat', 'lancia', 'alfa-romeo', 'abarth', 'opel', 'vauxhall', 'ford', 'dacia']

/** Por marca, desde 1980: [hasta el año (sin incluirlo), llave]. La última entrada llega hasta hoy. */
const BY_MAKE: Record<string, Array<[number, KeyFamily]>> = {
  ferrari: [[1995, 'oldblack'], [2009, 'ferrari-old'], [2020, 'ferrari-red'], [Infinity, 'ferrari']],
  lamborghini: [[1995, 'oldblack'], [2011, 'lambo-flip'], [Infinity, 'hex']],
  bmw: [[1998, 'bmw-classic'], [2007, 'bmw-diamond'], [2016, 'bmw-smart'], [Infinity, 'bmw-display']],
  mini: [[2001, 'oldblack'], [Infinity, 'mini']],
  mercedes: [[1998, 'merc-classic'], [2009, 'merc-switch'], [2016, 'merc-chrome'], [Infinity, 'merc-black']],
  volkswagen: [[1995, 'oldblack'], [1998, 'transponder'], [2020, 'flip-vag'], [Infinity, 'vw-mqb']],
  skoda: [[1995, 'oldblack'], [1998, 'transponder'], [2020, 'flip-vag'], [Infinity, 'skoda']],
  seat: [[1995, 'oldblack'], [1998, 'transponder'], [2020, 'flip-vag'], [Infinity, 'seat']],
  cupra: [[Infinity, 'cupra']],
  audi: [[1995, 'oldblack'], [1998, 'transponder'], [2008, 'audi-flip'], [2016, 'audi-smart'], [Infinity, 'audi-new']],
  bentley: [[1995, 'oldblack'], [2003, 'transponder'], [Infinity, 'bentley']],
  toyota: [[1995, 'oldblack'], [2016, 'toyota'], [Infinity, 'smart']],
  honda: [[1995, 'oldblack'], [1998, 'transponder'], [2013, 'jdm'], [Infinity, 'smart']],
  nissan: [[2003, 'nissan-old'], [2008, 'jdm'], [Infinity, 'nissan']],
  subaru: [[1995, 'oldblack'], [2008, 'subaru'], [Infinity, 'smart']],
  mazda: [[1995, 'oldblack'], [1998, 'transponder'], [2013, 'jdm'], [Infinity, 'mazda']],
  hyundai: [[1995, 'oldblack'], [2008, 'transponder'], [Infinity, 'hyundai']],
  kia: [[1995, 'oldblack'], [2008, 'transponder'], [Infinity, 'kia']],
  ford: [[1998, 'ford-oval'], [2015, 'ford-flip'], [Infinity, 'ford-smart']],
  renault: [[1995, 'oldblack'], [2001, 'transponder'], [Infinity, 'card']],
  peugeot: [[1995, 'oldblack'], [2005, 'transponder'], [Infinity, 'peugeot']],
  citroen: [[1995, 'oldblack'], [2005, 'transponder'], [Infinity, 'citroen']],
  fiat: [[1995, 'oldblack'], [2005, 'transponder'], [Infinity, 'fiat']],
  'alfa-romeo': [[1995, 'oldblack'], [2005, 'transponder'], [2016, 'flip-euro'], [Infinity, 'alfa']],
  lancia: [[1995, 'lancia'], [2005, 'transponder'], [Infinity, 'flip-euro']],
  tesla: [[Infinity, 'tesla']],
  mclaren: [[Infinity, 'mclaren']],
  chevrolet: [[1995, 'oldblack'], [2008, 'transponder'], [2020, 'flip-euro'], [Infinity, 'chevrolet']],
  dodge: [[1995, 'oldblack'], [2008, 'transponder'], [Infinity, 'dodge']],
  volvo: [[1995, 'oldblack'], [2008, 'transponder'], [Infinity, 'volvo']],
  jaguar: [[1995, 'oldblack'], [2008, 'transponder'], [Infinity, 'jaguar']],
  maserati: [[1995, 'oldblack'], [2008, 'transponder'], [Infinity, 'maserati']],
}
const ALIAS: Record<string, string> = {
  'rolls-royce': 'bmw', smart: 'mercedes', maybach: 'mercedes', 'mercedes-amg': 'mercedes', 'mercedes-benz': 'mercedes',
  lexus: 'toyota', acura: 'honda', infiniti: 'nissan', datsun: 'nissan', genesis: 'hyundai', alpine: 'renault', dacia: 'renault',
  ds: 'citroen', abarth: 'fiat', corvette: 'chevrolet', chrysler: 'dodge', jeep: 'dodge', 'land-rover': 'jaguar',
}

const slug = (make: string) => make.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-')

// competición de circuito: sin llave de contacto, se arrancan con cortacorrientes y botón (rally y calle, no)
const RACE_NO_KEY = /\b(gt-?[1-4]|lmgt\d?|gte|gtp|lmp\d?|lmdh|lmh|hypercar|dtm|tcr|nascar|super-gt|group-c|grupo-c|indycar|f[1-4]|prototipo|resistencia|turismos?|touring)\b/
// los Porsche de calle que se llaman GT2/GT3/GT4 sí llevan llave; los de carreras añaden R, Cup, RSR o Clubsport
const roadPorsche = (model: string) => /\bgt ?[234]\b/i.test(model) && !/\bgt ?[234] ?(r|cup)\b|clubsport|\brsr\b/i.test(model)

/**
 * Qué llave llevaba un coche de esa marca y año (1970-hoy). Es la llave real de la época, no la pieza exacta de cada modelo:
 * muchos modelos compartían llave. Sin año se supone de hoy: casi todos los coches de los simuladores son actuales.
 */
export function keyFamily(make: string, year?: number, category?: string, model = ''): KeyFamily {
  const m = slug(make)
  const y = year ?? new Date().getFullYear()
  const kind = slug(category ?? '')
  // un coche de carreras no tiene llave: cuelga la etiqueta roja de boxes. Antes de 1980 los de resistencia y GT aún la llevaban
  if (/formul|monoplaz/.test(kind) || (y >= 1980 && RACE_NO_KEY.test(kind) && !(m === 'porsche' && roadPorsche(model)))) return 'pit-tag'
  if (m === 'porsche') return y < 1998 ? 'porsche-classic' : y < 2010 ? 'porsche-flip' : 'porsche-body'
  if (y < 1980) return 'classic'
  const table = BY_MAKE[ALIAS[m] ?? m]
  if (table) return table.find(([until]) => y < until)![1]
  if (y < 1995) return 'oldblack'
  if (ASIA.includes(m)) return y < 1998 ? 'transponder' : y < 2013 ? 'jdm' : 'smart'
  if (EURO.includes(m)) return y < 2005 ? 'transponder' : y < 2020 ? 'flip-euro' : 'smart'
  return y < 2008 ? 'transponder' : y < 2015 ? 'flip-euro' : 'smart'
}

/** Una balda por categoría, en orden alfabético; los coches sin categoría van al final. */
export function shelves(vehicles: Vehicle[]): Array<[string, Vehicle[]]> {
  const map = new Map<string, Vehicle[]>()
  for (const v of vehicles) {
    const name = categoryLabel(v.category) || 'Sin categoría'
    map.set(name, [...(map.get(name) ?? []), v])
  }
  const last = (name: string) => Number(name === 'Sin categoría')
  return [...map].sort(([a], [b]) => last(a) - last(b) || a.localeCompare(b, 'es'))
}

const hash = (text: string) => [...text].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7)

// los coches que crea el juego vienen sin categoría: en estos simuladores todos son de carreras, y un dorsal (#50) delata una inscripción
const RACE_SIMS = ['Le Mans Ultimate', 'iRacing']

export const familyOf = (car: Vehicle): KeyFamily =>
  car.simulators?.some((s) => RACE_SIMS.includes(s)) || /#\d/.test(car.model ?? '')
    ? 'pit-tag'
    : keyFamily(car.make, car.year, `${car.category ?? ''} ${car.subcategory ?? ''}`, car.model)

/** Los colores de las etiquetas de boxes. */
const TAG_COLORS = ['#e10600', '#0a5cff', '#00913f', '#e09b00', '#f25c05', '#7b2fd6', '#008c9e', '#d6006c', '#3a414c', '#5e8c00', '#8a4b12', '#1a2a7a']

/** Un color por coche con etiqueta: sale de su id (así no cambia al filtrar) y no se repite hasta gastar todos. */
export function tagColors(vehicles: Vehicle[]): Map<string, string> {
  const used = TAG_COLORS.map(() => 0)
  const tagged = vehicles.filter((v) => familyOf(v) === 'pit-tag').sort((a, b) => a.id.localeCompare(b.id))
  return new Map(tagged.map((car) => {
    const least = Math.min(...used)
    let i = hash(car.id) % TAG_COLORS.length
    while (used[i] > least) i = (i + 1) % TAG_COLORS.length
    used[i]++
    return [car.id, TAG_COLORS[i]]
  }))
}

// tiñe solo lo rojo de la foto: el blanco de las letras y el gris del metal (rojo = verde) se quedan como están
const tint = (color: string) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255).map((c) => `${c} ${1 - c} 0 0 0`).join(' ') + ' 0 0 0 1 0'

/** Un péndulo amortiguado: ángulo (rad) y velocidad angular. drive es el empujón de quien lo sostiene. */
export interface Pendulum {
  a: number
  v: number
}

export function swing(p: Pendulum, dt: number, stiffness: number, damping: number, drive = 0): number {
  const accel = -stiffness * Math.sin(p.a) - damping * p.v + drive
  p.v += accel * dt
  p.a = Math.max(-0.55, Math.min(0.55, p.a + p.v * dt))
  return accel
}

/**
 * Física de las llaves: cada llavero es un péndulo y la llave cuelga de él, así que se retrasa al moverse.
 * Solo se mueven al pasar el ratón por encima. Sin animación si el sistema la reduce.
 */
function useSwingingKeys(ids: string) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = ref.current
    if (!root || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const bodies = [...root.querySelectorAll<HTMLElement>('.hook')].map((hook) => ({
      hook,
      hang: hook.querySelector<HTMLElement>('.hang')!,
      fob: { a: 0, v: 0 },
      tail: { a: 0, v: 0 },
    }))
    let frame = 0
    let before = 0
    const tick = (now: number) => {
      const dt = Math.min((now - before) / 1000 || 0.016, 0.034)
      before = now
      let moving = false
      for (const b of bodies) {
        if (!b.fob.a && !b.fob.v && !b.tail.a && !b.tail.v) continue
        const accel = swing(b.fob, dt, 30, 1.5)
        swing(b.tail, dt, 52, 2, -accel * 0.9)
        if (Math.abs(b.fob.a) + Math.abs(b.tail.a) + (Math.abs(b.fob.v) + Math.abs(b.tail.v)) / 10 < 0.004) {
          b.fob.a = b.fob.v = b.tail.a = b.tail.v = 0
        } else moving = true
        b.hang.style.rotate = `${b.fob.a}rad`
        // se buscan cada vez: al llegar la foto de la llave el dibujo cambia
        const tail = b.hook.querySelector<SVGGElement>('.fob-key')
        if (tail) tail.style.rotate = `${b.tail.a}rad`
      }
      frame = moving ? requestAnimationFrame(tick) : 0
    }
    const push = (b: (typeof bodies)[number], v: number) => {
      b.fob.v = Math.max(-4.5, Math.min(4.5, b.fob.v + v))
      if (!frame) {
        before = performance.now()
        frame = requestAnimationFrame(tick)
      }
    }
    const bodyAt = (target: EventTarget | null) => bodies.find((b) => b.hook.contains(target as Node))
    // al entrar en un llavero se le da un toque; moverse por encima lo empuja hacia donde va el ratón
    const over = (e: PointerEvent) => {
      const b = bodyAt(e.target)
      if (b && e.pointerType === 'mouse' && !b.hook.contains(e.relatedTarget as Node)) push(b, e.movementX < 0 ? 1.6 : -1.6)
    }
    const move = (e: PointerEvent) => {
      const b = bodyAt(e.target)
      if (b && e.pointerType === 'mouse' && e.movementX) push(b, -Math.max(-24, Math.min(24, e.movementX)) * 0.035)
    }
    root.addEventListener('pointerover', over)
    root.addEventListener('pointermove', move)
    return () => {
      cancelAnimationFrame(frame)
      root.removeEventListener('pointerover', over)
      root.removeEventListener('pointermove', move)
    }
  }, [ids])

  return ref
}

/** Una anilla partida vista de frente: render de dos vueltas de alambre de acero (scripts/render-hardware.py). */
function Ring({ cx, cy, r, clip }: { cx: number; cy: number; r: number; clip?: string }) {
  const k = r * (26 / 22)
  return <image href={art('ring')} x={cx - k} y={cy - k} width={k * 2} height={k * 2} clip-path={clip} />
}

/** La anilla de acero que cuelga del gancho: la correa de cuero la rodea por abajo y la llave cuelga de ella. */
const KeyRing = () => <Ring cx={80} cy={31} r={22} />

/** Degradado y recorte de las anillas, una sola vez por llavero. */
function RingDefs() {
  return (
    <defs>
      <clipPath id="ring-top"><rect x="0" y="0" width="160" height="43" /></clipPath>
      {/* la mitad izquierda de una anilla: la que pasa por delante de la llave al entrar en su agujero */}
      <clipPath id="left-half" clipPathUnits="objectBoundingBox"><rect width="0.5" height="1" /></clipPath>
      {/* el tramo de alambre que sale del agujero de la llave por delante de ella */}
      <clipPath id="loop-front"><rect x="80" y="44" width="14" height="14" /></clipPath>
      {/* el logo, marcado a fuego en el cuero: hundido y oscuro, con el filo de abajo cogiendo luz */}
      <filter id="deboss" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0 0 0 0 0.03  0 0 0 0 0.018  0 0 0 0 0.01  0 0 0 0.85 0" /></filter>
      <filter id="deboss-lip" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 0.93  0 0 0 0 0.82  0 0 0 0.5 0" /></filter>
    </defs>
  )
}

/** El llavero: lengüeta de cuero con la chapa de la marca y, delante, la llave de ese coche colgando de las anillas. */
function KeyFob({ car, color }: { car: Vehicle; color?: string }) {
  const key = slug(car.make)
  const logo = logoFile(car.make)
  const make = car.make.toLocaleUpperCase('es')
  const family = familyOf(car)
  const own = usePhotoUrl(car.keyPhotoId || undefined)
  const [hx, hy, angle, link] = HANG[family]
  // con anilla pequeña (radio 34), la grande la coge por arriba, justo dentro de su alambre
  const top = link === 2 ? hy - 62 : hy
  const side = hash(car.id) % 2 === 1 ? -1 : 1
  const oval = key === 'ford'
  const badge = logo && `${import.meta.env.BASE_URL}logos/${logo}`
  return (
    <svg class="fob" viewBox="0 0 160 222" aria-hidden="true">
      <RingDefs />
      <KeyRing />
      {color && (
        <filter id={`tag-${color.slice(1)}`} color-interpolation-filters="sRGB">
          <feColorMatrix type="matrix" values={tint(color)} />
        </filter>
      )}
      {/* la lengüeta de cuero con la marca marcada, abierta hacia un lado y detrás para dejar ver la llave */}
      <g transform={`rotate(${27 * side} 80 36) translate(80 36) scale(0.58) translate(-80 -36)`}>
        <image href={art(`leather-${hash(key) % LEATHERS}`)} x="0" y="34" width="160" height="190" />
        {badge ? (
          <>
            <image href={badge} x={oval ? 30 : 44} y={(oval ? 127 : 114) + 1.6} width={oval ? 100 : 72} height={oval ? 46 : 72} filter="url(#deboss-lip)" />
            <image href={badge} x={oval ? 30 : 44} y={oval ? 127 : 114} width={oval ? 100 : 72} height={oval ? 46 : 72} filter="url(#deboss)" />
          </>
        ) : (
          <text x="80" y="164" font-size="40" text-anchor="middle" fill="#1a0f08" fill-opacity="0.7">{make.slice(0, 2)}</text>
        )}
      </g>
      <g class="fob-key">
        {own ? (
          <g transform={`rotate(${-19 * side} 80 40)`}>
            <image href={own.url} x="42" y="36" width="76" height="176" preserveAspectRatio="xMidYMin meet" />
          </g>
        ) : (
          <>
            {/* colgada de su agujero en lo más bajo de la anilla, girada hasta donde la deja su peso */}
            <g transform={`translate(80 53) rotate(${angle}) scale(${4 / 15}) translate(${-hx} ${-top})`}>
              {/* la argolla o la anilla pequeña quedan por detrás: la llave tapa la parte que se mete en ella */}
              {link === 1 && <image href={art('key-bail')} x={hx - 27.5} y={hy - 15} width="51" height="40" />}
              {link === 2 && <Ring cx={hx} cy={hy - 34} r={34} />}
              <image href={art(`key-${family}`)} width="432" height="1080" filter={color && `url(#tag-${color.slice(1)})`} />
              {/* la anilla pequeña entra en el agujero por delante de la llave y sale por detrás */}
              {link === 2 && <Ring cx={hx} cy={hy - 34} r={34} clip="url(#left-half)" />}
            </g>
            {/* ensartada: el alambre entra por detrás y sale del agujero por delante */}
            <g clip-path="url(#loop-front)"><KeyRing /></g>
          </>
        )}
      </g>
      <g clip-path="url(#ring-top)"><KeyRing /></g>
    </svg>
  )
}

/** El armario de llaves del garaje: cada coche cuelga de su gancho; al coger una llave se abre su ficha. */
export function KeyCabinet({ vehicles, all = vehicles, picked, onPick }: { vehicles: Vehicle[]; all?: Vehicle[]; picked?: string; onPick: (v: Vehicle) => void }) {
  const ref = useSwingingKeys(vehicles.map((v) => v.id).join())
  const colors = tagColors(all)
  return (
    <div class="cabinet" ref={ref}>
      {shelves(vehicles).map(([name, cars]) => (
        <section class="shelf" key={name} aria-label={name}>
          <h2 class="shelf-plaque">
            <span>{name}</span>
          </h2>
          <ul>
            {cars.map((car) => (
              <li key={car.id}>
                <button data-id={car.id} class={`hook${picked === car.id ? ' picked' : ''}`} onClick={() => onPick(car)} aria-label={`Abrir ${car.make} ${car.model}`}>
                  <span class="hang">
                    <KeyFob car={car} color={colors.get(car.id)} />
                  </span>
                  {/* los nombres van fuera de lo que se balancea */}
                  <span class="hook-tag">
                    <span class="hook-make">{car.make}</span>
                    <span class="hook-model">{car.model}</span>
                  </span>
                </button>
              </li>
            ))}
            {/* ganchos libres: sitio para los próximos coches */}
            {Array.from({ length: (PER_SHELF - (cars.length % PER_SHELF)) % PER_SHELF }, (_, n) => (
              <li class={n < (3 - (cars.length % 3)) % 3 ? 'hook-free' : 'hook-free wide'} key={n} aria-hidden="true" />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
