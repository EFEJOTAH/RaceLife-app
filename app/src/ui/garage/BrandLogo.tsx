import { LOGO_FILES } from './brandLogos'

/** Nombres alternativos de una marca → el nombre con el que figura en la lista de logos. */
const ALIAS: Record<string, string> = {
  alfa: 'alfa romeo', vw: 'volkswagen', chevy: 'chevrolet', mercedes: 'mercedes-benz', 'mercedes-amg': 'mercedes-benz', amg: 'mercedes-benz',
  'bmw m': 'bmw', 'toyota gazoo racing': 'toyota', 'gazoo racing': 'toyota', gr: 'toyota', corvette: 'chevrolet', 'cupra racing': 'cupra', 'ds automobiles': 'ds',
}

const clean = (s: string) => s.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

/** Archivo del logo de una marca («Alfa Romeo» → alfa-romeo.svg), probando el nombre entero y luego solo la primera palabra («Toyota GR» → Toyota). */
export function logoFile(make: string): string | undefined {
  const full = clean(make)
  const first = full.split(/[\s-]+/)[0]
  for (const n of [ALIAS[full] ?? full, ALIAS[first] ?? first]) {
    const file = LOGO_FILES[n.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')]
    if (file) return file
  }
  return undefined
}

/** Logo de la marca: solo el emblema, sin fondo ni letras, guardado en la app (se ve también sin conexión). Si no hay logo de esa marca, no se muestra nada. */
export function BrandLogo({ make, mark }: { make: string; mark?: boolean }) {
  const file = logoFile(make)
  if (!file) return null
  return <img class={mark ? 'brand-logo brand-mark' : 'brand-logo'} src={`${import.meta.env.BASE_URL}logos/${file}`} alt={`Logo ${make}`} loading="lazy" />
}
