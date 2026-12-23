// Carpeta donde van los mods de cada juego en este PC. La página solo manda el id del juego, nunca una ruta.
const fs = require('node:fs')
const path = require('node:path')

/** Bibliotecas de Steam (la principal y las de otros discos), según libraryfolders.vdf. */
function steamLibraries(steam = path.join(process.env['ProgramFiles(x86)'] || 'C:/Program Files (x86)', 'Steam')) {
  try {
    const vdf = fs.readFileSync(path.join(steam, 'steamapps', 'libraryfolders.vdf'), 'utf8')
    // el .vdf escribe las barras dobles; path.normalize las deja en una
    return [steam, ...[...vdf.matchAll(/"path"\s+"([^"]+)"/g)].map((m) => path.normalize(m[1]))]
  } catch {
    return [steam]
  }
}

const DRIVES = ['C:/', 'D:/', 'E:/', 'F:/']
/** ¿Es la carpeta de Richard Burns Rally? */
const isRbr = (dir) => fs.existsSync(path.join(dir, 'Maps', 'Tracks.ini'))
/** RBR no tiene sitio fijo (se instala en la raíz de un disco, en «Games»…): se reconoce por sus archivos. */
const rbrCandidates = (drives) =>
  drives.flatMap((d) => ['Richard Burns Rally', 'Games/Richard Burns Rally', 'Juegos/Richard Burns Rally', 'RBR', 'Program Files (x86)/SCi Games/Richard Burns Rally'].map((p) => path.join(d, p)))

/** La instalación de Assetto Corsa con la que de verdad se juega: la que aparece en su registro (puede haber varias). */
function acPlayed(documents) {
  try {
    const log = fs.readFileSync(path.join(documents, 'Assetto Corsa', 'logs', 'log.txt'), 'utf8')
    const found = /([A-Za-z]:[\\/][^\r\n"*?<>|]*?[\\/]assettocorsa)(?=[\\/])/i.exec(log)
    return found ? [path.join(path.normalize(found[1]), 'content')] : []
  } catch {
    return []
  }
}

/** Devuelve la carpeta de mods del juego que exista, o undefined si el juego no está (o aún no ha creado su carpeta). */
function modFolder(id, { home, documents, localAppData, libraries = steamLibraries(), drives = DRIVES }) {
  if (id === 'rbr') return rbrCandidates(drives).find(isRbr)
  const game = (...p) => libraries.map((l) => path.join(l, 'steamapps', 'common', ...p))
  const candidates = {
    ac: [...acPlayed(documents), ...game('assettocorsa', 'content')],
    ace: [path.join(home, 'Saved Games', 'ACE', 'mods')],
    acr: [path.join(localAppData, 'acr', 'Saved', 'Paks'), ...game('Assetto Corsa Rally')],
    beamng: [path.join(localAppData, 'BeamNG', 'BeamNG.drive', 'current', 'mods'), path.join(localAppData, 'BeamNG.drive', 'current', 'mods')],
    ets2: [path.join(documents, 'Euro Truck Simulator 2', 'mod')],
    // estos no tienen carpeta de mods: la del juego, o donde van sus pinturas y reglajes
    ams2: game('Automobilista 2'),
    iracing: [path.join(documents, 'iRacing')],
    lmu: game('Le Mans Ultimate'),
    rf2: [...game('rFactor 2', 'Packages'), ...game('rFactor 2')],
  }
  return Object.hasOwn(candidates, id) ? candidates[id].find((p) => fs.existsSync(p)) : undefined
}

const GAME_IDS = ['ac', 'ace', 'acr', 'ams2', 'beamng', 'ets2', 'iracing', 'lmu', 'rbr', 'rf2']

/** Carpetas elegidas a mano (archivo JSON en los datos de la app): { idJuego: ruta }. Nunca las manda la página. */
function readChosen(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'))
    return data && typeof data === 'object' ? data : {}
  } catch {
    return {}
  }
}

/** Guarda la carpeta elegida para un juego; ids inventados no se guardan. */
function saveChosen(file, id, dir) {
  if (!GAME_IDS.includes(id)) return false
  fs.writeFileSync(file, JSON.stringify({ ...readChosen(file), [id]: dir }, null, 2))
  return true
}

/** La carpeta elegida a mano si sigue existiendo; si no, la que se detecta sola. */
function findFolder(id, file, dirs) {
  const chosen = GAME_IDS.includes(id) ? readChosen(file)[id] : undefined
  return typeof chosen === 'string' && fs.existsSync(chosen) ? chosen : modFolder(id, dirs)
}

/** La carpeta del juego para leer nombres: la elegida a mano solo si de verdad es la de RBR. */
function rbrRoot(file, dirs) {
  const chosen = readChosen(file).rbr
  return typeof chosen === 'string' && isRbr(chosen) ? chosen : modFolder('rbr', dirs)
}

module.exports = { modFolder, steamLibraries, saveChosen, findFolder, rbrRoot }
