// Fotos de coches que traen los juegos instalados. La página pide la lista de un juego y una foto por su id: nunca manda rutas.
const fs = require('node:fs')
const path = require('node:path')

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

/** Los bytes de la foto de ese coche o circuito, o null. */
function carPhoto(game, root, id) {
  const car = carList(game, root).find((c) => c.id === id)
  return car ? { bytes: fs.readFileSync(car.file), mime: car.file.endsWith('.png') ? 'image/png' : 'image/jpeg' } : null
}

module.exports = { carList, carPhoto }
