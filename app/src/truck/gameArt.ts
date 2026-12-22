// Imágenes sacadas de los archivos de ETS2 (public/juego/, fuera de git). Si falta alguna, el dashboard usa la foto de Commons.
import type { TrailerKind } from './look'

const TRUCKS: [RegExp, string][] = [
  [/scania.*streamline/, 'scania.streamline'],
  [/scania.*\bs\b/, 'scania.s_2016'],
  [/scania.*\br\b.*2009/, 'scania.r'],
  [/scania/, 'scania.r_2016'],
  [/volvo.*(2009|classic)/, 'volvo.fh16'],
  [/volvo.*fh/, 'volvo.fh16_2012'],
  [/\bman\b.*tgx/, 'man.tgx_euro6'],
  [/daf.*105/, 'daf.xf'],
  [/daf.*xf/, 'daf.xf_euro6'],
  [/iveco.*stralis$/, 'iveco.stralis'],
  [/iveco/, 'iveco.hiway'],
  [/mercedes.*(mp3|2009)/, 'mercedes.actros'],
  [/mercedes/, 'mercedes.actros2014'],
  [/renault.*magnum/, 'renault.magnum'],
  [/renault.*premium/, 'renault.premium'],
  [/renault.*\bt\b/, 'renault.t'],
]

const TRAILERS: Record<TrailerKind, string> = {
  lona: 'scs_box', frigo: 'scs_box', cisterna: 'scs_fueltank', plataforma: 'scs_flatbed', contenedor: 'scs_flatbed',
  madera: 'scs_log', volquete: 'scs_dumper', coches: 'scs_flatbed', gondola: 'scs_lowbed',
}

const base = () => `${import.meta.env.BASE_URL}juego/`

let installed: Promise<boolean> | undefined
/** El instalador público no lleva los archivos de ETS2: sin ellos se enseña la foto de Commons, no un visor vacío. */
export const hasGameArt = () => (installed ??= fetch(`${base()}index.json`).then((r) => r.json()).then(() => true, () => false))

export function gameTruck(truck: string): string | undefined {
  const hit = TRUCKS.find(([re]) => re.test(truck.trim().toLowerCase()))
  return hit && `${base()}render/${hit[1]}.webp`
}
/** Por el id que usa el propio juego (renault.t), como viene en la partida guardada. */
export const gameTruckById = (id: string) => (TRUCKS.some(([, known]) => known === id) ? `${base()}render/${id}.webp` : undefined)
/** El visor 3D de ese camión, a partir de su imagen. */
/** `cargo` es el id de la carga en el juego; `fixed` deja el remolque dicho aunque la carga tenga modelo. */
export function gameTruck3d(art: string, trailer?: string, company = '', cargo = '', fixed = false) {
  const id = gameCompany(company)?.match(/([^/]+)\.png$/)?.[1]
  return art.replace(/render\/(.+)\.webp$/, '_3d/index.html?t=$1') + (trailer ? `&r=${trailer}${id ? `&e=${id}` : ''}${/^\w+$/.test(cargo) ? `&c=${cargo}${fixed ? '&fijo=1' : ''}` : ''}` : '')
}
export const gameTrailer = (kind: TrailerKind) => `${base()}remolques/${TRAILERS[kind]}.png`
export const gameCompany = (name: string) => `${base()}empresas/${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_')}.png`
