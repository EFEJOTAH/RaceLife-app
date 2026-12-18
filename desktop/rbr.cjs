// Richard Burns Rally manda números (tramo y ranura del coche); los nombres están en los archivos del propio juego.
const fs = require('node:fs')
const path = require('node:path')

const BTB = 41 // todos los tramos BTB llegan con este número (que es también un tramo original, Cote D'Arbroz)

const read = (...p) => { try { return fs.readFileSync(path.join(...p), 'utf8') } catch { return '' } }
const section = (ini, name) => ini.split(/^\[/m).find((s) => s.startsWith(`${name}]`)) ?? ''
const value = (text, key) => new RegExp(`^[ \\t]*${key}[ \\t]*=[ \\t]*"?([^"\\r\\n]*)`, 'mi').exec(text)?.[1].trim()

/** RallySimFans escribe el nombre en Cars.ini; en los coches originales queda el de su carpeta. */
function carName(root, slot) {
  const car = section(read(root, 'Cars', 'Cars.ini'), `Car0${slot}`)
  return value(car, 'CarName') || value(car, 'FileName')?.split('\\')[1]
}

/** Nombre y longitud (m) de un tramo: de la lista de RallySimFans o, sin ella, del Tracks.ini del juego. */
function stageInfo(root, id) {
  let list = []
  try { list = JSON.parse(read(root, 'rsfdata', 'cache', 'stages_data.json')) } catch { /* sin RallySimFans */ }
  const s = Array.isArray(list) ? list.find((x) => Number(x.id) === id) : undefined
  if (s) return { name: s.name, length: Number(s.length) }
  const map = section(read(root, 'Maps', 'Tracks.ini'), `Map${String(id).padStart(2, '0')}`)
  const name = value(map, 'StageName')
  return name ? { name, length: Number(value(map, 'Length')) * 1000 } : undefined
}

/** `startM`: metros hasta la meta vistos en la salida (si se vio), para no dar por bueno el tramo de otra vez. */
function stageName(root, index, startM) {
  if (index !== BTB) return stageInfo(root, index)?.name
  // el tramo BTB de verdad lo apunta RallySimFans: el último de práctica y el último que escribió en su registro
  const recent = value(section(read(root, 'rsfdata', 'cache', 'recent.ini'), 'PracticeStage'), 'id')
  const logged = [...read(root, 'rsfdata', 'logFile.txt').matchAll(/\((\d+)\)[ \t\r]*$/gm)].pop()?.[1]
  // shortcut: margen del 3 % sin medir conduciendo; si los BTB salen como «Tramo BTB de X km», ampliarlo
  const fits = (s) => s && (startM === undefined || Math.abs(s.length - startM) <= s.length * 0.03)
  return [recent, logged, BTB].map((id) => (id ? stageInfo(root, Number(id)) : undefined)).find(fits)?.name
}

/** Para cada paquete, { car, track }. Los archivos se releen solo al cargar un tramo. `findRoot` da la carpeta del juego. */
function createRbrNames(findRoot) {
  let cached
  return (msg) => {
    const steps = msg.readUInt32LE(0)
    const stage = msg.readInt32LE(4)
    const slot = msg.readInt32LE(56)
    if (cached && cached.stage === stage && cached.slot === slot && steps >= cached.steps) {
      cached.steps = steps
      return cached.names
    }
    const toEnd = msg.readFloatLE(20)
    const startM = msg.readFloatLE(12) <= 0 && toEnd > 0 ? toEnd : undefined
    const root = findRoot()
    const fallback = stage === BTB && startM ? `Tramo BTB de ${(startM / 1000).toFixed(1)} km` : undefined
    const names = root ? { car: carName(root, slot), track: stageName(root, stage, startM) ?? fallback } : { track: fallback }
    cached = { stage, slot, steps, names }
    return names
  }
}

module.exports = { createRbrNames, carName, stageName }
