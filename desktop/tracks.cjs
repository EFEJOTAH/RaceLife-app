// Pistas creadas en RaceLife: se escriben en content/tracks de Assetto Corsa, cada una en su carpeta «rl_…».
// Solo se toca una carpeta que tenga nuestra ficha (racelife.json); las demás pistas ni se miran.
const fs = require('node:fs')
const path = require('node:path')

const MARK = 'racelife.json'
const ID = /^rl_[a-z0-9_]{1,40}$/
/** Lo único que la página puede escribir dentro de la carpeta de la pista. */
const FILE = /^(rl_[a-z0-9_]+\.kn5|map\.png|racelife\.json|ai\/fast_lane\.ai|data\/(surfaces|map)\.ini|ui\/(ui_track\.json|preview\.png|outline\.png))$/

function tracksDir(content) {
  const dir = content && path.join(content, 'tracks')
  if (!dir || !fs.existsSync(dir)) throw new Error('No encuentro Assetto Corsa. Elige su carpeta «content» en Mods.')
  return dir
}

function installTrack(content, id, files) {
  if (!ID.test(id) || !Array.isArray(files) || !files.every((f) => FILE.test(f?.path) && f.data instanceof Uint8Array)) throw new Error('Pista no válida.')
  const dir = path.join(tracksDir(content), id)
  if (fs.existsSync(dir) && !fs.existsSync(path.join(dir, MARK))) throw new Error(`Ya hay una pista «${id}» que no es de RaceLife. Cambia el nombre.`)
  fs.mkdirSync(dir, { recursive: true })
  // la ficha primero: si algo falla a medias, la carpeta sigue siendo nuestra y se puede rehacer o borrar
  for (const f of [...files].sort((a, b) => Number(b.path === MARK) - Number(a.path === MARK))) {
    const to = path.join(dir, f.path)
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.writeFileSync(to, f.data)
  }
  return dir
}

function listTracks(content) {
  const dir = tracksDir(content)
  return fs.readdirSync(dir).filter((n) => ID.test(n)).flatMap((n) => {
    try {
      const info = JSON.parse(fs.readFileSync(path.join(dir, n, MARK), 'utf8'))
      return info && typeof info === 'object' ? [{ ...info, id: n }] : []
    } catch {
      return []
    }
  })
}

/** La carpeta de una pista nuestra, o undefined. */
function trackPath(content, id) {
  if (!ID.test(id)) return undefined
  const dir = path.join(tracksDir(content), id)
  return fs.existsSync(path.join(dir, MARK)) ? dir : undefined
}

module.exports = { installTrack, listTracks, trackPath }
