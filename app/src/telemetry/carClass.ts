// La categoría de un coche por su nombre, para que el ingeniero use las ventanas de temperatura y presión que le tocan.
const LABELS = {
  calle: 'Deportivo',
  superdeportivo: 'Superdeportivo',
  hiperdeportivo: 'Hiperdeportivo',
  utilitario: 'Utilitario',
  berlina: 'Berlina',
  muscle: 'Muscle',
  suv: 'SUV y todoterreno',
  pickup: 'Pick-up',
  clasico: 'Clásico e histórico',
  turismo: 'Turismo (TCR, DTM)',
  gt: 'GT3, GT4, GT2 y copas',
  nascar: 'NASCAR y stock cars',
  drift: 'Drift',
  rally: 'Rally',
  raid: 'Rally raid y buggy',
  prototipo: 'Hypercar, LMDh y LMP',
  f1: 'Fórmula 1',
  indycar: 'IndyCar',
  formula: 'F2, F3 y F4',
  monoplaza: 'Monoplaza clásico',
  kart: 'Kart',
  camion: 'Camión de carreras',
  furgoneta: 'Furgoneta',
}
export type CarClass = keyof typeof LABELS
export const carClassLabel = (name: string): string => LABELS[carClass(name)]

// de lo más concreto a lo más general: gana la primera que encaja
const RULES: [CarClass, RegExp][] = [
  ['kart', /\bkart|karting|rotax/],
  ['camion', /cami[oó]n|truck racing|race truck|scania|\bman tg|freightliner/],
  ['rally', /rally|wrc|\br5\b|group [ab]\b|grupo [ab]\b|quattro s1|delta (s4|hf|integrale)|stratos|\b037\b|fabia rs/],
  ['raid', /dakar|raid|buggy|baja|trophy truck|\butv\b|side.by.side/],
  ['f1', /\bf1\b|formula ?(1|one|uno)|f[oó]rmula ?1|\bsf-?\d\d|\brb\d\d\b|\bw1\d\b|\bmcl\d\d/],
  ['indycar', /indy ?car|dallara ir|\bir-?\d\d/],
  ['monoplaza', /(lotus (25|49|72|98t))|monoplaza cl|historic formula|formula ford|formula vee/],
  ['formula', /\bf[2-4]\b|formula|f[oó]rmula|tatuus|super ?formula|monoplaza/],
  ['prototipo', /lmp|lmdh|\blmh\b|hypercar|prototip|prototype|\b499p\b|\b963\b|\bgr010\b|\b919\b|\br18\b|\b956\b|\b962\b|group c|grupo c|radical/],
  ['nascar', /nascar|stock ?car|cup series/],
  ['drift', /drift/],
  ['gt', /\bgt[24e]\b|\bgt3\b(?!.*\brs\b)|\bgte\b|gt3 ?(cup|r\b|evo)|\bcup\b|challenge|super trofeo|trofeo|\bgtd\b|\bgt500\b|\bgt300\b/],
  ['turismo', /\btcr\b|\bdtm\b|btcc|wtcc|wtcr|touring|turismo/],
  ['hiperdeportivo', /bugatti|koenigsegg|pagani|laferrari|\bp1\b|\b918\b|valkyrie|rimac|senna\b/],
  ['superdeportivo', /ferrari|lamborghini|mclaren|\br8\b|huracan|aventador|\bnsx\b|\bford gt\b|\bmc20\b|corvette c8/],
  ['clasico', /\b19[0-7]\d\b|cl[aá]sic|classic|hist[oó]ric|vintage|250 gto|\be-type\b|cobra/],
  ['muscle', /mustang|camaro|challenger|charger|corvette|\bgto\b|muscle/],
  ['pickup', /pick.?up|hilux|ranger|f-?150|raptor|amarok|navara/],
  ['furgoneta', /furgoneta|\bvan\b|transporter|transit|sprinter/],
  ['suv', /\bsuv\b|todoterreno|4x4|defender|wrangler|land cruiser|cayenne|\burus\b|\bx[3-7]\b|\bq[3-8]\b|macan/],
  ['utilitario', /\bfiesta\b|\bpolo\b|\bclio\b|\bgolf\b|\b208\b|\b500\b|ibiza|yaris|\bmini\b|corsa\b|abarth|hatch|utilitario/],
  ['berlina', /berlina|sedan|saloon|\bm5\b|\brs6\b|passat|giulia|panamera|serie [357]|taycan/],
]

/** De qué categoría es un coche. Manda su nombre (un GT3 RS es de calle aunque su categoría diga GT3); la categoría decide solo si el nombre no dice nada. */
export function carClass(name: string, category = ''): CarClass {
  if (/gt3 rs|gt2 rs|gt4 rs/i.test(name)) return 'calle'
  const byName = byText(name)
  return byName === 'calle' && category.trim() ? byText(category) : byName
}

function byText(name: string): CarClass {
  // «Assetto Corsa» no es un Opel Corsa
  const t = name.toLowerCase().replace(/assetto corsa( \w+)?/g, '')
  return RULES.find(([, re]) => re.test(t))?.[0] ?? 'calle'
}
