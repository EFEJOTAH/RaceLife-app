// Cómo se dibuja lo que conduces: la cabina sale de la marca del camión y el remolque, de lo que dice el juego o de la carga.
export type CabShape = 'europea' | 'americana'
export type TrailerKind = 'lona' | 'frigo' | 'cisterna' | 'plataforma' | 'contenedor' | 'madera' | 'volquete' | 'coches' | 'gondola'

const BRANDS: [RegExp, string, CabShape, string][] = [
  [/scania/, 'SCANIA', 'europea', '#d7262e'],
  [/volvo.*vnl|\bvnl/, 'VOLVO', 'americana', '#2b5ca8'],
  [/volvo/, 'VOLVO', 'europea', '#2b5ca8'],
  [/daf/, 'DAF', 'europea', '#1d4f9c'],
  [/\bman\b/, 'MAN', 'europea', '#c9ced3'],
  [/mercedes/, 'MERCEDES', 'europea', '#e4e7ea'],
  [/renault/, 'RENAULT', 'europea', '#f2b705'],
  [/iveco/, 'IVECO', 'europea', '#2457c5'],
  [/peterbilt/, 'PETERBILT', 'americana', '#b3202a'],
  [/kenworth/, 'KENWORTH', 'americana', '#c23b22'],
  [/freightliner/, 'FREIGHTLINER', 'americana', '#e4e7ea'],
  [/western ?star/, 'WESTERN STAR', 'americana', '#2f6f4f'],
  [/international/, 'INTERNATIONAL', 'americana', '#d96c1a'],
  [/mack/, 'MACK', 'americana', '#8a6d2f'],
]

export function cabFor(truck: string, game: 'ETS2' | 'ATS') {
  const hit = BRANDS.find(([re]) => re.test(truck.toLowerCase()))
  return hit ? { label: hit[1], shape: hit[2], color: hit[3] } : { label: '', shape: game === 'ATS' ? 'americana' as const : 'europea' as const, color: '#e9eded' }
}

// En orden: lo más concreto primero. Nombres en español y en inglés, porque el juego los manda en el idioma en que lo tengas.
const TRAILERS: [TrailerKind, RegExp][] = [
  ['coches', /car ?transport|portacoches|\bcars?\b|coches|vehicles|veh[ií]culos/],
  ['gondola', /low ?(boy|bed|loader)|g[oó]ndola|excavat|excavad|bulldozer|tractor|harvester|cosechadora|transformer|transformador|machin|maquinaria/],
  ['madera', /\blogs?\b|log ?trailer|troncos|madera|lumber|timber/],
  ['cisterna', /tank|cistern|fuel|diesel|gasolin|petrol|milk|leche|chemical|qu[ií]mic|\bgas\b|oxygen|ox[ií]geno|acid|[aá]cido/],
  ['frigo', /refrig|reefer|frigo|frozen|congelad|meat|carne|fish|pescado|vegetable|verdura|fruit|fruta|naranja|yogur|cheese|queso|ice ?cream|helado/],
  ['volquete', /dump|tipper|volquete|bañera|gravel|grava|sand\b|arena|coal|carb[oó]n|\bore\b|mineral|grain|grano|cereal|wheat|trigo/],
  ['contenedor', /container|contenedor/],
  ['plataforma', /flat ?bed|plataforma|steel|acero|pipes?\b|tuber[ií]a|beams?|vigas|bricks|ladrillo|concrete|hormig[oó]n|coils?|bobinas/],
  ['lona', /curtain|box|lona|furniture|muebles/],
]

/** `trailer` es lo que diga el juego del remolque; si no dice nada reconocible, manda la carga. */
export function trailerFor(trailer: string, cargo: string): TrailerKind {
  for (const text of [trailer, cargo]) {
    const t = text.toLowerCase().replace(/[_.]/g, ' ')
    const hit = TRAILERS.find(([, re]) => re.test(t))
    if (hit) return hit[0]
  }
  return 'lona'
}

/** Cada empresa tiene siempre el mismo color. */
export function companyColor(name: string): string {
  let h = 0
  for (const c of name.trim().toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return `hsl(${h % 360} 62% 42%)`
}
