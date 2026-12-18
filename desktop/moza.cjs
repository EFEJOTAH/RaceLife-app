// Lee lo que el programa oficial de MOZA (Pit House) ya sabe de tu equipo: aro puesto, fotos,
// mapa de botones y ajustes cargados. Solo lee; nada de MOZA se copia dentro de la app.
const { readFileSync, readdirSync, statSync } = require('fs')
const { join } = require('path')
const zlib = require('zlib')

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

/** Un fichero de dentro de un zip (los .mzpreset lo son). */
function unzipEntry(buf, wanted) {
  let end = buf.length - 22
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--
  if (end < 0) return null
  let o = buf.readUInt32LE(end + 16)
  for (let i = 0; i < buf.readUInt16LE(end + 10); i++) {
    const nameLen = buf.readUInt16LE(o + 28)
    if (buf.toString('utf8', o + 46, o + 46 + nameLen) === wanted) {
      const local = buf.readUInt32LE(o + 42)
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28)
      const raw = buf.subarray(start, start + buf.readUInt32LE(o + 20))
      return buf.readUInt16LE(o + 10) === 8 ? zlib.inflateRawSync(raw) : raw
    }
    o += 46 + nameLen + buf.readUInt16LE(o + 30) + buf.readUInt16LE(o + 32)
  }
  return null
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

/** bin: carpeta `bin` de Pit House. docs: «Documentos/MOZA Pit House». */
function readMoza(bin, docs) {
  const info = readRcc(readFileSync(join(bin, 'general.product_infos.rcc')))
  const art = readRcc(readFileSync(join(bin, 'resource.rcc')))
  const cfg = json(info('/general.product_infos/config.json'))
  const products = Array.isArray(cfg) ? cfg : Object.values(cfg).find(Array.isArray)
  const photo = (p) => png(info(`/general.product_infos/images/${p.imageFileName}.png`))
  const out = { gear: [] }

  // El aro puesto es el último cuyos ajustes ha tocado Pit House
  const rimDir = join(docs, 'LocalParameters', 'Steering')
  const rim = list(rimDir)
    .filter((f) => f.endsWith('.json'))
    .sort((a, b) => statSync(join(rimDir, b)).mtimeMs - statSync(join(rimDir, a)).mtimeMs)[0]
  if (rim) {
    const id = rim.slice(0, -5)
    const p = products.find((x) => x.productCategory === 'Steering Wheel' && x.productTypeRegexPattern !== '.*' && new RegExp(x.productTypeRegexPattern).test(id))
    if (p) {
      const code = p.imageFileName.replace(/^img_|@2x$/g, '')
      out.rim = {
        code,
        name: p.names.en_US,
        photo: png(art(`/images/Steering/img_${code.toUpperCase()}_Wheel.png`)) ?? photo(p),
        map: png(art(`/images/Steering/ButtonId/Dark/img_${code}_buttonId.png`)),
      }
    }
  }

  // Ajustes cargados ahora (base y pedales), y de qué modelo son
  let ini = ''
  try {
    ini = readFileSync(join(docs, 'Presets', 'config.ini'), 'utf8')
  } catch {
    /* sin ajustes guardados */
  }
  const used = ini.split(/^\[/m).find((s) => s.startsWith('LastUsedPreset]')) ?? ''
  const ids = [...used.matchAll(/=\s*([\w-]+)/g)].map((m) => m[1])
  for (const [type, category, kind] of [['Motor', 'Wheel Base', 'Base'], ['Pedals', 'Pedals', 'Pedales']]) {
    for (const id of ids) {
      let preset
      try {
        preset = json(unzipEntry(readFileSync(join(docs, 'Presets', type, `${id}.mzpreset`)), 'preset.json'))
      } catch {
        continue // ese id es de otro tipo de aparato
      }
      const want = norm(preset.devices?.[0] ?? '')
      const p = want && products.find((x) => x.productCategory === category && norm(x.names.en_US).startsWith(want.replace(/(\D)\d$/, '$1')))
      out.gear.push({ kind, name: p ? p.names.en_US : preset.devices?.[0], photo: p ? photo(p) : undefined, preset: preset.name })
      const q = preset.deviceParams ?? {}
      // Pit House guarda el giro por lado: el total es el doble
      if (type === 'Motor' && q.maximumSteeringAngle) Object.assign(out, { degrees: 2 * q.maximumSteeringAngle, ffb: q.gameForceFeedbackStrength, torque: q.maximumTorque })
      break
    }
  }
  return out
}

module.exports = { readRcc, unzipEntry, readMoza }
