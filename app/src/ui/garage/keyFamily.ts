// Qué llave le toca a cada coche, cómo cuelga y en qué balda va. Todo son datos y reglas: las piezas se montan en keyMeshes.ts.
import { categoryLabel } from '../../domain/taxonomy'
import type { Vehicle } from '../../domain/types'
import { plain } from '../../lib/text'
import HANG from './hang.json'

/** De dónde cuelga cada llave de verdad (lo mide scripts/keys/cut.mjs): [x, y, ángulo, unión, alto]. Ver `carKey`. */
export type KeyFamily = keyof typeof HANG | 'pit-tag'
type Eras = Array<[until: number, key: KeyFamily]>

const now = Infinity
const GM: Eras = [[2008, 'oldblack'], [now, 'opel-flip']]

/** Por marca, desde 1980: [hasta el año (sin incluirlo), llave]. */
const BY_MAKE: Record<string, Eras> = {
  porsche: [[1989, 'porsche-old'], [1998, 'porsche-classic'], [2010, 'porsche-flip'], [now, 'porsche-new']],
  ferrari: [[1995, 'oldblack'], [2010, 'ferrari-old'], [2020, 'ferrari-red'], [now, 'ferrari']],
  lamborghini: [[1995, 'oldblack'], [2011, 'lambo-flip'], [now, 'hex']],
  maserati: [[2001, 'oldblack'], [2013, 'maserati-old'], [now, 'maserati']],
  bugatti: [[1997, 'oldblack'], [now, 'bugatti']],
  koenigsegg: [[now, 'koenigsegg']],
  pagani: [[now, 'pagani']],
  mclaren: [[1999, 'oldblack'], [now, 'mclaren']],
  'aston-martin': [[1995, 'oldblack'], [2005, 'transponder'], [now, 'aston']],
  lotus: [[1995, 'oldblack'], [2001, 'lotus-elise'], [2022, 'lotus-old'], [now, 'lotus']],
  bentley: [[2003, 'oldblack'], [now, 'bentley']],
  'rolls-royce': [[2003, 'oldblack'], [2018, 'rolls-old'], [now, 'rolls']],
  bmw: [[1998, 'bmw-classic'], [2007, 'bmw-diamond'], [2017, 'bmw-smart'], [now, 'bmw-g']],
  mini: [[2001, 'oldblack'], [now, 'mini']],
  mercedes: [[1998, 'merc-classic'], [2009, 'merc-switch'], [2016, 'merc-chrome'], [now, 'merc-amg']],
  smart: [[2007, 'smart-old'], [now, 'smart-car']],
  volkswagen: [[1998, 'oldblack'], [2020, 'flip-vag'], [now, 'vw-mqb']],
  skoda: [[1998, 'oldblack'], [2020, 'flip-vag'], [now, 'skoda']],
  seat: [[1998, 'oldblack'], [2020, 'flip-vag'], [now, 'seat']],
  cupra: [[now, 'cupra']],
  audi: [[1998, 'oldblack'], [2008, 'audi-flip'], [2016, 'audi-smart'], [now, 'audi-new']],
  opel: [[1998, 'oldblack'], [2009, 'opel-old'], [2022, 'opel-flip'], [now, 'peugeot-smart']],
  holden: [[2007, 'holden'], [now, 'opel-flip']],
  ford: [[1998, 'ford-oval'], [2015, 'ford-flip'], [now, 'ford-new']],
  renault: [[1998, 'oldblack'], [2008, 'renault-old'], [2016, 'card'], [now, 'renault-new']],
  alpine: [[1996, 'oldblack'], [now, 'card']],
  dacia: [[2013, 'renault-old'], [now, 'dacia']],
  peugeot: [[1998, 'oldblack'], [2006, 'peugeot-old'], [2016, 'peugeot'], [now, 'peugeot-smart']],
  citroen: [[1998, 'oldblack'], [2006, 'citroen-old'], [now, 'citroen']],
  ds: [[2015, 'citroen'], [now, 'peugeot-smart']],
  fiat: [[1998, 'oldblack'], [2007, 'fiat-old'], [now, 'fiat']],
  abarth: [[1998, 'oldblack'], [2007, 'fiat-old'], [now, 'abarth']],
  'alfa-romeo': [[1998, 'oldblack'], [2008, 'alfa-old'], [2016, 'alfa-mito'], [now, 'alfa']],
  lancia: [[1998, 'lancia'], [2008, 'fiat-old'], [now, 'fiat']],
  volvo: [[2000, 'oldblack'], [2009, 'volvo-old'], [2016, 'volvo-mid'], [now, 'volvo']],
  polestar: [[now, 'polestar']],
  saab: [[1998, 'oldblack'], [now, 'saab']],
  jaguar: [[1995, 'oldblack'], [2009, 'transponder'], [now, 'jaguar']],
  'land-rover': [[1995, 'oldblack'], [2004, 'landrover-old'], [2010, 'landrover-flip'], [2018, 'landrover-mid'], [now, 'landrover']],
  mg: [[2012, 'oldblack'], [now, 'mg']],
  toyota: [[1998, 'oldblack'], [2010, 'toyota'], [2018, 'toyota-mid'], [now, 'toyota-smart']],
  lexus: [[1998, 'oldblack'], [2006, 'toyota'], [2013, 'lexus-old'], [now, 'lexus']],
  honda: [[1998, 'oldblack'], [2013, 'honda-old'], [2016, 'honda-flip'], [now, 'honda-smart']],
  acura: [[1998, 'oldblack'], [2013, 'honda-old'], [now, 'acura']],
  nissan: [[2003, 'nissan-old'], [now, 'nissan-smart']],
  infiniti: [[2003, 'nissan-old'], [now, 'infiniti']],
  subaru: [[1992, 'oldblack'], [2008, 'subaru-gc8'], [2015, 'subaru-old'], [now, 'subaru-smart']],
  mazda: [[2003, 'oldblack'], [2013, 'mazda-flip'], [2019, 'mazda-mid'], [now, 'mazda']],
  mitsubishi: [[1992, 'oldblack'], [2008, 'mitsubishi'], [now, 'mitsubishi-smart']],
  suzuki: [[1998, 'oldblack'], [2017, 'suzuki-old'], [now, 'suzuki-new']],
  hyundai: [[2006, 'oldblack'], [2012, 'hyundai-smart'], [2021, 'hyundai'], [now, 'hyundai-new']],
  kia: [[2006, 'oldblack'], [2012, 'hyundai-smart'], [now, 'kia']],
  genesis: [[now, 'genesis']],
  tesla: [[2017, 'tesla-fob'], [now, 'tesla']],
  chevrolet: GM, gmc: GM, buick: GM, pontiac: GM,
  corvette: [[2014, 'oldblack'], [2020, 'corvette'], [now, 'corvette-new']],
  cadillac: [[2003, 'oldblack'], [now, 'cadillac']],
  dodge: [[2004, 'oldblack'], [2008, 'chrysler-old'], [2011, 'fobik'], [now, 'dodge']],
  jeep: [[2004, 'oldblack'], [2008, 'chrysler-old'], [2011, 'fobik'], [now, 'jeep']],
}
const ALIAS: Record<string, string> = {
  maybach: 'mercedes', 'mercedes-amg': 'mercedes', 'mercedes-benz': 'mercedes', vw: 'volkswagen', alfa: 'alfa-romeo', vauxhall: 'opel',
  datsun: 'nissan', chrysler: 'jeep', ram: 'jeep', rover: 'land-rover', 'range-rover': 'land-rover',
}
/** Modelos que no llevan la llave de su marca: [marca, modelo, desde el año, llaves]. */
const BY_MODEL: Array<[string, RegExp, number, Eras]> = [
  ['chevrolet', /corvette/i, 1980, BY_MAKE.corvette],
  ['ford', /mustang|shelby/i, 2015, [[2018, 'mustang-15'], [now, 'mustang']]],
  ['nissan', /gt-?r\b/i, 2007, [[now, 'nissan-gtr']]],
  ['nissan', /\b3[57]0 ?z/i, 2003, [[now, 'nissan-z']]],
  ['toyota', /supra|\bgr\b/i, 2019, [[now, 'toyota-gr']]],
  ['toyota', /hilux|proace/i, 2010, [[now, 'toyota-flip']]],
  ['toyota', /camry|tacoma|tundra/i, 2010, [[2018, 'toyota-head']]],
  ['porsche', /cayenne/i, 2002, [[2011, 'porsche-cayenne']]],
  ['tesla', /model [sx]|roadster/i, 2008, [[now, 'tesla-fob']]],
]

export const slug = (make: string) => plain(make).replace(/[^a-z0-9]+/g, '-')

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
  if (y < 1980 && m !== 'porsche') return 'classic'
  const brand = ALIAS[m] ?? m
  const own = BY_MODEL.find(([of, name, from]) => of === brand && y >= from && name.test(model))
  const at = (eras?: Eras) => eras?.find(([until]) => y < until)?.[1]
  // una marca sin llave propia lleva una lisa de su época, sin ningún escudo
  return at(own?.[3]) ?? at(BY_MAKE[brand]) ?? (y < 1998 ? 'oldblack' : y < 2018 ? 'opel-flip' : 'mg')
}

/** Una balda por categoría, en orden alfabético; los coches sin categoría van al final. */
export function shelves(vehicles: Vehicle[]): Array<[string, Vehicle[]]> {
  const map = new Map<string, Vehicle[]>()
  for (const v of vehicles) {
    const name = categoryLabel(v.category) || 'Sin categoría'
    const shelf = map.get(name)
    if (shelf) shelf.push(v)
    else map.set(name, [v])
  }
  const last = (name: string) => Number(name === 'Sin categoría')
  return [...map].sort(([a], [b]) => last(a) - last(b) || a.localeCompare(b, 'es'))
}

export const hash = (text: string) => [...text].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7)

// los coches que crea el juego vienen sin categoría: en estos simuladores todos son de carreras, y un dorsal (#50) delata una inscripción
const RACE_SIMS = ['Le Mans Ultimate', 'iRacing']

export const familyOf = (car: Vehicle): KeyFamily =>
  car.simulators?.some((s) => RACE_SIMS.includes(s)) || /#\d/.test(car.model ?? '')
    ? 'pit-tag'
    : keyFamily(car.make, car.year, `${car.category ?? ''} ${car.subcategory ?? ''}`, car.model)

/** Los colores de las etiquetas de boxes. */
export const TAG_COLORS = ['#e10600', '#0a5cff', '#00913f', '#e09b00', '#f25c05', '#7b2fd6', '#008c9e', '#d6006c', '#3a414c', '#5e8c00', '#8a4b12', '#1a2a7a']

/** Qué volante lleva: el de fórmula, el de prototipo, el de GT, el redondo de turismos y rallies o el de NASCAR. */
export type WheelKind = 'formula' | 'proto' | 'gt' | 'touring' | 'stock'
const WHEELS: Array<[WheelKind, RegExp]> = [
  ['formula', /formul|monoplaz|\b(f-?[1-4]|indycar|dallara)\b/],
  ['proto', /\b(prototipos?|lmp\d?|lmdh|lmh|gtp|hypercar|group-c|grupo-c|499p|963|gr010|9x8|sc63|a424|m-hybrid|oreca|ligier)\b/],
  ['stock', /\b(nascar|stock-car|next-gen)\b/],
  ['gt', /\b(gt-?[1-4]|lmgt\d?|gte|dtm|super-gt|resistencia)\b/],
]
export const wheelOf = (car: Vehicle): WheelKind => {
  const kind = slug(`${car.category ?? ''} ${car.subcategory ?? ''} ${car.model ?? ''}`)
  return WHEELS.find(([, is]) => is.test(kind))?.[0] ?? 'touring'
}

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
