// Lee lo que el programa oficial de MOZA (Pit House) ya sabe de tu equipo: tus aros y el puesto, fotos,
// mapa de botones, ajustes cargados, firmware y temperatura del motor. Solo lee; nada de MOZA se copia dentro de la app.
const { closeSync, fstatSync, openSync, readFileSync, readSync, readdirSync, statSync } = require('fs')
const { join } = require('path')
const zlib = require('zlib')
const { zipEntry } = require('./carphotos.cjs')

/** Recursos de Qt (.rcc): un índice en árbol y los ficheros, a veces comprimidos con zlib. */
function readRcc(buf) {
  if (buf.toString('latin1', 0, 4) !== 'qres') throw new Error('no es un .rcc')
  const [version, tree, data, names] = [4, 8, 12, 16].map((o) => buf.readUInt32BE(o))
  const size = version >= 2 ? 22 : 14
  const name = (o) => Buffer.from(buf.subarray(names + o + 6, names + o + 6 + 2 * buf.readUInt16BE(names + o))).swap16().toString('utf16le')
  const files = new Map()
  const walk = (i, path) => {
    const o = tree + i * size
    const full = i ? `${path}/${name(buf.readUInt32BE(o))}` : ''
    const flags = buf.readUInt16BE(o + 4)
    if (flags & 2) {
      for (let k = 0; k < buf.readUInt32BE(o + 6); k++) walk(buf.readUInt32BE(o + 10) + k, full)
    } else files.set(full, { flags, at: data + buf.readUInt32BE(o + 10) })
  }
  walk(0, '')
  return (path) => {
    const f = files.get(path)
    if (!f || f.flags & 4) return null // zstd: MOZA no lo usa en lo que se lee aquí
    const raw = buf.subarray(f.at + 4, f.at + 4 + buf.readUInt32BE(f.at))
    return f.flags & 1 ? zlib.inflateSync(raw.subarray(4)) : raw
  }
}

const json = (buf) => JSON.parse(buf.toString('utf8').replace(/^﻿/, ''))
const png = (buf) => (buf ? `data:image/png;base64,${buf.toString('base64')}` : undefined)
const list = (dir) => {
  try {
    return readdirSync(dir)
  } catch {
    return []
  }
}
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '')

/** Los últimos bytes de un registro: crecen durante horas y solo interesa el final. */
function tail(file, bytes) {
  const fd = openSync(file, 'r')
  try {
    const { size } = fstatSync(fd)
    const buf = Buffer.alloc(Math.min(size, bytes))
    readSync(fd, buf, 0, buf.length, size - buf.length)
    return buf.toString('utf8')
  } finally {
    closeSync(fd)
  }
}
const newest = (dir, test) => list(dir).filter((f) => test.test(f)).map((f) => ({ f, at: statSync(join(dir, f)).mtimeMs })).sort((a, b) => b.at - a.at).map((x) => x.f)

/** El firmware de cada aparato: Pit House lo apunta en su registro cada vez que uno se conecta. */
function firmwares(local) {
  const out = {}
  for (const f of newest(join(local, 'Logs'), /-Common\.log$/).slice(0, 6)) {
    const log = tail(join(local, 'Logs', f), 4e6)
    for (const m of log.matchAll(/connectedState:1, productCategory:([\w ]+?),[^\n]*\n[^\n]*?"appFirmwareVersion":"([\d.]+)"/g)) if (!Object.hasOwn(out, m[1])) out[m[1]] = m[2]
  }
  return out
}

/** Grados del motor, si la última lectura es de hace menos de diez minutos. */
function motorTemp(local, now = Date.now()) {
  const last = tail(join(local, 'Motor_Temprature_Log.log'), 2000).trim().split('\n').at(-1) ?? ''
  const at = Date.parse(last.slice(0, 19).replace(' ', 'T'))
  const degrees = [...last.matchAll(/\[(-?[\d.]+)°C\]/g)].map((m) => +m[1])
  return degrees.length && Math.abs(now - at) < 600e3 ? Math.round(Math.max(...degrees)) : undefined
}
const attempt = (f) => {
  try {
    return f()
  } catch {
    return undefined
  }
}

/** bin: carpeta `bin` de Pit House. docs: «Documentos/MOZA Pit House». local: la suya en AppData/Local, con los registros. */
function readMoza(bin, docs, local) {
  const info = readRcc(readFileSync(join(bin, 'general.product_infos.rcc')))
  const art = readRcc(readFileSync(join(bin, 'resource.rcc')))
  const cfg = json(info('/general.product_infos/config.json'))
  const products = Array.isArray(cfg) ? cfg : Object.values(cfg).find(Array.isArray)
  const photo = (p) => png(info(`/general.product_infos/images/${p.imageFileName}.png`))
  const firmware = attempt(() => firmwares(local)) ?? {}

  // Los ajustes cargados ahora, uno por aparato
  const ini = attempt(() => readFileSync(join(docs, 'Presets', 'config.ini'), 'utf8')) ?? ''
  const used = ini.split(/^\[/m).find((s) => s.startsWith('LastUsedPreset]')) ?? ''
  const ids = [...used.matchAll(/=\s*([\w-]+)/g)].map((m) => m[1])
  // un id que no se abre es de otro tipo de aparato
  const presets = (type) => ids.flatMap((id) => attempt(() => json(zipEntry(join(docs, 'Presets', type, `${id}.mzpreset`), 'preset.json'))) ?? [])

  // Los aros: Pit House guarda un fichero por cada uno, y el puesto es el último que ha tocado
  const rims = presets('Steering Wheel')
  // la lista de programas de Windows se queda con la versión del instalador; la de verdad va en el nombre del registro
  const version = attempt(() => newest(join(local, 'Logs'), /-Common\.log$/)[0].match(/-([\d.]+)-/)[1])
  const out = { version, rims: [] }
  for (const file of newest(join(docs, 'LocalParameters', 'Steering'), /\.json$/)) {
    const id = file.slice(0, -5)
    const p = products.find((x) => x.productCategory === 'Steering Wheel' && x.productTypeRegexPattern !== '.*' && new RegExp(x.productTypeRegexPattern).test(id))
    if (!p) continue
    const code = p.imageFileName.replace(/^img_|@2x$/g, '')
    const preset = rims.find((x) => x.devices?.[0] && norm(id).startsWith(norm(x.devices[0])))
    const lights = preset?.deviceParams?.indicatorLedEffects?.find((e) => e.enabled)
    out.rims.push({
      code,
      name: id, // el fichero lleva el modelo exacto («CS V2.1»); el catálogo, el de la familia («CS V2»)
      photo: png(art(`/images/Steering/img_${code.toUpperCase()}_Wheel.png`)) ?? photo(p),
      map: png(art(`/images/Steering/ButtonId/Dark/img_${code}_buttonId.png`)),
      preset: preset?.name,
      brightness: preset?.deviceParams?.newIndicatorGroupBrightness,
      shiftFrom: lights?.percentages?.[0],
      shiftAt: lights?.blinkThreshold_percentage,
    })
  }
  if (out.rims[0]) out.rims[0].firmware = firmware['Steering Wheel']

  for (const [type, category, key] of [['Motor', 'Wheel Base', 'base'], ['Pedals', 'Pedals', 'pedals']]) {
    const preset = presets(type)[0]
    if (!preset) continue
    const want = norm(preset.devices?.[0] ?? '')
    const p = want && products.find((x) => x.productCategory === category && norm(x.names.en_US).startsWith(want.replace(/(\D)\d$/, '$1')))
    const q = preset.deviceParams ?? {}
    out[key] = { name: p ? p.names.en_US.replace(/ (Base|Pedals)$/, '') : preset.devices?.[0], photo: p ? photo(p) : undefined, preset: preset.name, firmware: firmware[category] }
    if (key === 'base') Object.assign(out.base, {
      temp: attempt(() => motorTemp(local)),
      degrees: q.maximumSteeringAngle && 2 * q.maximumSteeringAngle, // Pit House guarda el giro por lado
      ffb: q.gameForceFeedbackStrength,
      torque: q.maximumTorque,
      speed: q.maximumSteeringSpeed,
      filter: q.gameForceFeedbackFilter,
      spring: q.mechanicalSpringStrength,
      damper: q.mechanicalDamper,
      friction: q.mechanicalFriction,
      inertia: q.naturalInertiaV2 ?? q.naturalInertia,
      speedDamping: q.speedDependentDamping,
      softLimit: q.softLimitStrength,
    })
  }
  return out
}

module.exports = { readRcc, readMoza, motorTemp, firmwares }
