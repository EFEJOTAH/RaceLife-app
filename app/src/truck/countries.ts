// En qué país está una ciudad del juego. El juego solo manda el nombre, así que va por tabla.
import type { TruckGame } from './logbook'

// shortcut: tabla a mano (nombres locales, en inglés y en español); una ciudad de un mod o de un DLC nuevo sale «Sin identificar» hasta añadirla.
const ETS2: Record<string, string> = {
  AL: 'tirana durres vlore fier',
  AT: 'graz innsbruck klagenfurt linz salzburg salzburgo wien vienna viena',
  BA: 'sarajevo banjaluka mostar tuzla zenica',
  BE: 'brussel bruxelles brussels bruselas liege lieja',
  BG: 'burgas karlovo kozloduy pernik pirdop plovdiv ruse sofia varna velikotarnovo',
  CH: 'bern berne berna geneve geneva ginebra zurich',
  CZ: 'brno praha prague praga',
  DE: 'aachen aquisgran berlin bremen dortmund dresden dresde duisburg dusseldorf erfurt frankfurtammain frankfurt francfort hamburg hamburgo hannover hanover kassel kiel koln cologne colonia leipzig magdeburg mannheim munchen munich nurnberg nuremberg osnabruck rostock stuttgart travemunde',
  DK: 'aalborg esbjerg frederikshavn gedser hirtshals kobenhavn copenhagen copenhague odense',
  EE: 'kunda narva paldiski parnu tallinn tallin tartu',
  ES: 'acoruna coruna albacete algeciras almaraz almeria badajoz bailen barcelona bilbao burgos ciudadreal cordoba gijon granada huelva leon lleida lerida madrid malaga mengibar murcia obarco olivenza pamplona portsagunt puertodesagunto puertollano salamanca santander sevilla seville soria tarragona teruel valencia valladolid vandellos vigo villarreal zaragoza',
  FI: 'helsinki kotka kouvola lahti loviisa naantali olkiluoto pori tampere turku',
  FR: 'ajaccio bastia bayonne bayona bonifacio bordeaux burdeos bourges brest calais calvi civaux clermontferrand dijon golfech larochelle lehavre lemans lille limoges lirousse lilerousse lyon marseille marseilles marsella metz montpellier nantes nice niza orleans paluel paris portovecchio reims rennes roscoff saintalban saintalbandurhone saintlaurent strasbourg estrasburgo toulouse',
  GB: 'aberdeen birmingham cambridge cardiff carlisle dover edinburgh edimburgo felixstowe glasgow grimsby harwich liverpool london londres manchester newcastle newcastleupontyne plymouth sheffield southampton swansea',
  GR: 'alexandroupoli athina athens atenas ioannina kalamata kavala larisa larissa patra patras thessaloniki salonica volos',
  HR: 'dubrovnik osijek pula rijeka split zadar zagreb',
  HU: 'budapest debrecen pecs szeged',
  IT: 'ancona bari bologna bolonia cagliari cassino catania catanzaro firenze florence florencia genova genoa laspezia livorno messina milano milan napoli naples napoles olbia palermo parma pescara roma rome sassari suzzara taranto terni torino turin venezia venice venecia verona villasangiovanni',
  LT: 'kaunas klaipeda mazeikiai panevezys siauliai utena vilnius vilna',
  LU: 'luxembourg luxemburg luxemburgo',
  LV: 'daugavpils liepaja rezekne riga valmiera ventspils',
  ME: 'bar podgorica',
  MK: 'bitola skopje',
  NL: 'amsterdam groningen rotterdam',
  NO: 'bergen kristiansand oslo stavanger',
  PL: 'bialystok gdansk katowice krakow cracow cracovia lodz lublin olsztyn poznan szczecin warszawa warsaw varsovia wroclaw breslavia',
  PT: 'beja coimbra corticadas evora faro guarda lisboa lisbon olhao pontedesor porto oporto setubal sines',
  RO: 'albaiulia bacau brasov bucuresti bucharest bucarest cernavoda clujnapoca cluj constanta craiova galati huedin iasi mangalia pitesti resita sibiu targumures timisoara',
  RS: 'beograd belgrade belgrado kragujevac nis novisad',
  RU: 'kaliningrad luga pskov petersburg stpetersburg saintpetersburg sanpetersburgo sosnovybor vyborg',
  SE: 'goteborg gothenburg gotemburgo helsingborg jonkoping kalmar karlskrona linkoping malmo nynashamn orebro sodertalje stockholm estocolmo trelleborg uppsala vasteras vaxjo',
  SI: 'koper ljubljana liubliana maribor novomesto',
  SK: 'banskabystrica bratislava kosice',
  TR: 'edirne istanbul estambul tekirdag',
  XK: 'pristina',
}

const BY_CITY = new Map(Object.entries(ETS2).flatMap(([code, names]) => names.split(' ').map((n): [string, string] => [n, code])))

/** El nombre de una ciudad sin tildes ni letras especiales, para buscarla en las tablas. */
export const cityKey = (s: string) => s.normalize('NFD').toLowerCase().replace(/ł/g, 'l').replace(/ø/g, 'o').replace(/ı/g, 'i').replace(/[^a-z]/g, '')

/** Código de dos letras del país, o '' si no se conoce. */
export function countryOf(city: string, game: TruckGame): string {
  // shortcut: en ATS todas las ciudades publicadas son de EE. UU.; revisar si sale un mapa de México o Canadá
  if (game === 'ATS') return city ? 'US' : ''
  return BY_CITY.get(cityKey(city)) ?? ''
}
