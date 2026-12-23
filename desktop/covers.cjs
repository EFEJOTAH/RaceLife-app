// Las carátulas de los juegos: las que Steam ya tiene guardadas en este PC. RaceLife no lleva ninguna dentro.
const fs = require('node:fs')
const path = require('node:path')

const STEAM_ID = {
  'assetto-corsa': 244210, 'assetto-corsa-competizione': 805550, 'assetto-corsa-evo': 3058630, 'assetto-corsa-rally': 3917090, 'automobilista-2': 1066890,
  'beamng-drive': 284160, 'euro-truck-simulator-2': 227300, 'american-truck-simulator': 270880, iracing: 266410, 'le-mans-ultimate': 2399420, raceroom: 211500, 'rfactor-2': 365960,
}
const FILES = { portada: /^library_(600x900|capsule)\.jpg$/, fondo: /^library_hero\.jpg$/ }
const CACHE = path.join(process.env['ProgramFiles(x86)'] || 'C:/Program Files (x86)', 'Steam', 'appcache', 'librarycache')

/** El archivo de «/juegos/<juego>/<portada|fondo>», o undefined. Steam los deja sueltos o en una subcarpeta, según cuándo los bajó. */
function coverFile(pathname, cache = CACHE) {
  const [, root, game, kind] = pathname.split('/')
  if (root !== 'juegos' || !Object.hasOwn(STEAM_ID, game) || !Object.hasOwn(FILES, kind)) return undefined
  const dir = path.join(cache, String(STEAM_ID[game]))
  try {
    const hit = fs.readdirSync(dir, { recursive: true, encoding: 'utf8' }).find((f) => FILES[kind].test(path.basename(f)))
    return hit && path.join(dir, hit)
  } catch { return undefined } // sin Steam o sin ese juego
}

module.exports = { coverFile }
