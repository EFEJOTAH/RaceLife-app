// Fotos de coches que traen los juegos instalados. La página pide la lista de un juego y una foto por su id: nunca manda rutas.
const fs = require('node:fs')
const path = require('node:path')
const zlib = require('node:zlib')

const names = (dir) => { try { return fs.readdirSync(dir) } catch { return [] } }

/** { id, name, file } de cada coche con foto. `name` es el que da la telemetría de ese juego. `root`: carpeta del juego. */
function carList(game, root) {
  if (!root) return []
  if (game === 'ac') { // `root` es la carpeta «content»; la foto es la de su primer aspecto
    return names(path.join(root, 'cars')).flatMap((id) => {
      const skins = path.join(root, 'cars', id, 'skins')
      const file = names(skins).sort().map((s) => path.join(skins, s, 'preview.jpg')).find((f) => fs.existsSync(f))
      return file ? [{ id, name: id, file }] : []
    })
  }
  if (game === 'rbr') { // RallySimFans: nombre en su lista y foto por número
    let cars = []
    try { cars = JSON.parse(fs.readFileSync(path.join(root, 'rsfdata', 'cache', 'cars.json'), 'utf8')) } catch { return [] }
    return (Array.isArray(cars) ? cars : []).flatMap((c) => {
      const file = path.join(root, 'rsfdata', 'images', 'car_images', `${Number(c.id)}.jpg`)
      return c.name && fs.existsSync(file) ? [{ id: String(c.id), name: String(c.name), file }] : []
    })
  }
  if (game === 'actracks') { // circuitos: ui/preview.png, o uno por trazado en ui/<trazado>/preview.png
    return names(path.join(root, 'tracks')).flatMap((track) => {
      const ui = path.join(root, 'tracks', track, 'ui')
      return ['', ...names(ui)].flatMap((config) => {
        const file = path.join(ui, config, 'preview.png')
        const id = config ? `${track}/${config}` : track
        return fs.existsSync(file) ? [{ id, name: id, file }] : []
      })
    })
  }
  if (game === 'rbrtracks') { // RallySimFans: nombre del tramo en su lista y foto por número
    let stages = []
    try { stages = JSON.parse(fs.readFileSync(path.join(root, 'rsfdata', 'cache', 'stages_data.json'), 'utf8')) } catch { return [] }
    return (Array.isArray(stages) ? stages : []).flatMap((s) => {
      const file = path.join(root, 'rsfdata', 'images', 'stage_images', `${Number(s.id)}.png`)
      return s.name && fs.existsSync(file) ? [{ id: String(s.id), name: String(s.name), file }] : []
    })
  }
  return []
}

/** Un archivo de dentro de un zip, o null. No carga el zip entero: el de Le Mans Ultimate pesa 1,2 GB. */
function zipEntry(file, name) {
  const fd = fs.openSync(file, 'r')
  const read = (at, len) => { const b = Buffer.alloc(len); fs.readSync(fd, b, 0, len, at); return b }
  try {
    const size = fs.fstatSync(fd).size
    const tail = read(Math.max(0, size - 65557), Math.min(size, 65557))
    const end = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]))
    if (end < 0) return null
    const dir = read(tail.readUInt32LE(end + 16), tail.readUInt32LE(end + 12))
    for (let p = 0; p + 46 <= dir.length;) {
      const len = dir.readUInt16LE(p + 28)
      if (dir.toString('utf8', p + 46, p + 46 + len).replace(/\\/g, '/') === name) { // el de LMU separa con «\»
        const at = dir.readUInt32LE(p + 42)
        const head = read(at, 30)
        const data = read(at + 30 + head.readUInt16LE(26) + head.readUInt16LE(28), dir.readUInt32LE(p + 20))
        return dir.readUInt16LE(p + 10) === 8 ? zlib.inflateRawSync(data) : data
      }
      p += 46 + len + dir.readUInt16LE(p + 30) + dir.readUInt16LE(p + 32)
    }
    return null
  } finally {
    fs.closeSync(fd)
  }
}

/**
 * El modelo de cada coche de equipo, según los resultados que guarda el juego (Le Mans Ultimate y rFactor 2): «AF Corse #50:LM» es un
 * «Ferrari 499P». Los que has llevado tú van primero, del más reciente al más antiguo. Solo se leen coches: ni pilotos ni tiempos.
 */
async function teamCars(root) {
  const dir = root && path.join(root, 'UserData', 'Log', 'Results'), mine = new Map(), others = new Map()
  let files = []
  try { files = fs.readdirSync(dir).filter((f) => /\.xml$/i.test(f)).sort().reverse().slice(0, 300) } catch { /* sin resultados todavía */ }
  const unescape = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
  for (const file of files) {
    const xml = await fs.promises.readFile(path.join(dir, file), 'utf8').catch(() => '')
    for (const [, driver] of xml.matchAll(/<Driver>([\s\S]*?)<\/Driver>/g)) {
      const tag = (t) => unescape(driver.match(new RegExp(`<${t}>([^<]*)</${t}>`))?.[1].trim() ?? '')
      const name = tag('VehName'), model = tag('CarType')
      if (!name || !model) continue
      const list = tag('isPlayer') === '1' ? mine : others
      if (!list.has(name)) list.set(name, { id: path.win32.basename(tag('VehFile')).replace(/\.veh$/i, ''), name, model })
    }
  }
  return [...new Map([...others, ...mine]).values()].sort((a, b) => Number(mine.has(b.name)) - Number(mine.has(a.name)))
}

/** Coches de Le Mans Ultimate: los dice el propio juego abierto; la lista se guarda para cuando esté cerrado. */
async function lmuCars(cache, get = fetch) {
  try {
    const res = await get('http://localhost:6397/rest/sessions/getAllVehicles', { signal: AbortSignal.timeout(4000) })
    const cars = (await res.json()).map((v) => ({ id: String(v.id), name: String(v.desc) }))
    if (cars.length) {
      fs.writeFileSync(cache, JSON.stringify(cars))
      return cars
    }
  } catch { /* juego cerrado: vale la lista guardada */ }
  try { return JSON.parse(fs.readFileSync(cache, 'utf8')) } catch { return [] }
}

/** Fotos de Le Mans Ultimate: van dentro de la interfaz del juego (`Bin/UI.zip`). */
function lmuPhoto(game, root, id) {
  const zip = root && path.join(root, 'Bin', 'UI.zip')
  if (!zip || !fs.existsSync(zip)) return null
  const bytes = zipEntry(zip, game === 'lmu' ? `start/images/cars/${id}_frontAngle.webp` : `start/images/tracks/cards/${id}.webp`)
  return bytes ? { bytes, mime: 'image/webp' } : null
}

/** Los bytes de la foto de ese coche o circuito, o null. */
function carPhoto(game, root, id) {
  if (game === 'lmu' || game === 'lmutracks') return lmuPhoto(game, root, id)
  const car = carList(game, root).find((c) => c.id === id)
  return car ? { bytes: fs.readFileSync(car.file), mime: car.file.endsWith('.png') ? 'image/png' : 'image/jpeg' } : null
}

module.exports = { carList, carPhoto, lmuCars, teamCars, zipEntry }
