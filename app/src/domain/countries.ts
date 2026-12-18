/** País de origen (código ISO de 2 letras) de las marcas más habituales, para poner bandera sin pedírtelo. */
const MAKE_COUNTRY: Record<string, string> = {
  // Japón
  toyota: 'JP', honda: 'JP', nissan: 'JP', mazda: 'JP', subaru: 'JP', mitsubishi: 'JP', suzuki: 'JP', lexus: 'JP', datsun: 'JP', acura: 'JP', infiniti: 'JP', daihatsu: 'JP', isuzu: 'JP', yamaha: 'JP', kawasaki: 'JP',
  // Italia
  ferrari: 'IT', lamborghini: 'IT', maserati: 'IT', 'alfa romeo': 'IT', alfa: 'IT', fiat: 'IT', pagani: 'IT', abarth: 'IT', lancia: 'IT', ducati: 'IT', aprilia: 'IT', piaggio: 'IT', iveco: 'IT', 'de tomaso': 'IT',
  // Alemania
  porsche: 'DE', bmw: 'DE', mercedes: 'DE', 'mercedes-benz': 'DE', 'mercedes-amg': 'DE', audi: 'DE', volkswagen: 'DE', vw: 'DE', opel: 'DE', man: 'DE', smart: 'DE',
  // España
  seat: 'ES', cupra: 'ES', gasgas: 'ES',
  // Estados Unidos
  ford: 'US', chevrolet: 'US', dodge: 'US', tesla: 'US', cadillac: 'US', jeep: 'US', chrysler: 'US', pontiac: 'US', buick: 'US', gmc: 'US', ram: 'US', lincoln: 'US', 'harley-davidson': 'US', peterbilt: 'US', kenworth: 'US',
  // Reino Unido
  mclaren: 'GB', 'aston martin': 'GB', bentley: 'GB', 'rolls-royce': 'GB', lotus: 'GB', jaguar: 'GB', mini: 'GB', 'land rover': 'GB', 'range rover': 'GB', mg: 'GB', triumph: 'GB', caterham: 'GB', morgan: 'GB',
  // Francia
  renault: 'FR', peugeot: 'FR', citroen: 'FR', alpine: 'FR', bugatti: 'FR', ds: 'FR', matra: 'FR',
  // Otros
  volvo: 'SE', koenigsegg: 'SE', saab: 'SE', scania: 'SE', skoda: 'CZ', tatra: 'CZ', hyundai: 'KR', kia: 'KR', genesis: 'KR', dacia: 'RO', lada: 'RU', zastava: 'RS', tata: 'IN', mahindra: 'IN', byd: 'CN', geely: 'CN', nio: 'CN', rimac: 'HR', daf: 'NL', spyker: 'NL', ktm: 'AT',
}

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()

/** País de la marca, o undefined si no se conoce. */
export function countryForMake(make?: string): string | undefined {
  if (!make) return undefined
  const k = fold(make)
  // si el nombre entero no está, vale la primera palabra («Toyota Gazoo Racing» → Toyota, «BMW M» → BMW)
  return MAKE_COUNTRY[k] ?? MAKE_COUNTRY[k.split(/[\s-]+/)[0]]
}

/** Código ISO de 2 letras en mayúsculas, o undefined si no lo es. */
export function normalizeCountry(code: unknown): string | undefined {
  if (typeof code !== 'string') return undefined
  const c = code.trim()
  return /^[A-Za-z]{2}$/.test(c) ? c.toUpperCase() : undefined
}

/** Códigos que el navegador conoce pero no son países con bandera: reservados, antiguos o de territorios. */
const NOT_COUNTRIES = new Set(['AC', 'AN', 'BU', 'CP', 'CS', 'DD', 'DG', 'EA', 'EU', 'FX', 'IC', 'NT', 'QO', 'SU', 'TA', 'TP', 'UK', 'UN', 'YD', 'YU', 'ZR', 'XA', 'XB', 'ZZ'])

let byName: Map<string, string> | undefined
/** Todos los países con su nombre en español y en inglés, para entender «Italia», «Italy» o «Reino Unido». */
function nameTable(): Map<string, string> {
  if (byName) return byName
  const map = new Map<string, string>()
  const names = [new Intl.DisplayNames(['es'], { type: 'region' }), new Intl.DisplayNames(['en'], { type: 'region' })]
  for (let a = 65; a <= 90; a++) {
    for (let b = 65; b <= 90; b++) {
      const code = String.fromCharCode(a, b)
      if (NOT_COUNTRIES.has(code)) continue
      for (const n of names) {
        let v: string | undefined
        try { v = n.of(code) } catch { continue }
        if (v && v !== code && !map.has(fold(v))) map.set(fold(v), code)
      }
    }
  }
  // nombres corrientes que no son el oficial
  for (const [k, v] of Object.entries({ uk: 'GB', 'reino unido': 'GB', 'united kingdom': 'GB', 'gran bretana': 'GB', inglaterra: 'GB', escocia: 'GB', gales: 'GB', eeuu: 'US', usa: 'US', 'estados unidos de america': 'US', holanda: 'NL', 'paises bajos': 'NL', chequia: 'CZ', 'republica checa': 'CZ', rusia: 'RU', alsacia: 'FR' })) map.set(k, v)
  return (byName = map)
}

/** Código ISO de un país a partir de su nombre («Italia», «Italy») o del propio código; undefined si no se reconoce. */
export function countryCodeFromName(name?: string): string | undefined {
  if (!name) return undefined
  return normalizeCountry(name) ?? nameTable().get(fold(name))
}

/** Nombre del país en español a partir de su código («IT» → «Italia»). */
export function countryName(code?: string): string | undefined {
  const c = normalizeCountry(code)
  if (!c) return undefined
  try {
    const n = new Intl.DisplayNames(['es'], { type: 'region' }).of(c)
    return n && n !== c ? n : undefined
  } catch {
    return undefined
  }
}

let options: { code: string; name: string }[] | undefined
/** Todos los países con su nombre en español, por orden alfabético (para elegir la nacionalidad). */
export function countryOptions(): { code: string; name: string }[] {
  if (options) return options
  const out: { code: string; name: string }[] = []
  for (let a = 65; a <= 90; a++) {
    for (let b = 65; b <= 90; b++) {
      const code = String.fromCharCode(a, b)
      const name = NOT_COUNTRIES.has(code) ? undefined : countryName(code)
      if (name) out.push({ code, name })
    }
  }
  return (options = out.sort((x, y) => x.name.localeCompare(y.name, 'es')))
}
