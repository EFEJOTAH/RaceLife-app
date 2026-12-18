// Camioneros contratados en ETS2 y ATS, leídos de la partida guardada más reciente. Solo lectura.
// Las partidas van cifradas (ScsC: AES-256-CBC + zlib, con la clave fija del juego) y dentro en BSII, el formato binario de SCS.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const zlib = require('node:zlib')

const KEY = Buffer.from('2a5fcb1791d22fb60245b3d8369ed0b2c27371563fbf1f3c9edf6b11825a5d0a', 'hex')
const GAMES = { ETS2: { app: '227300', folder: 'Euro Truck Simulator 2' }, ATS: { app: '270880', folder: 'American Truck Simulator' } }

function parseSave(b) {
  if (b.toString('latin1', 0, 4) === 'ScsC') {
    const d = crypto.createDecipheriv('aes-256-cbc', KEY, b.subarray(36, 52))
    b = zlib.inflateSync(Buffer.concat([d.update(b.subarray(56)), d.final()]), { maxOutputLength: 256 * 1024 * 1024 })
  }
  if (b.toString('latin1', 0, 4) !== 'BSII') throw new Error('formato de partida no reconocido')
  let o = 8
  const move = (n) => { if (n > b.length - o) throw new Error('partida cortada'); o += n; return o - n }
  const u8 = () => b[move(1)], u32 = () => b.readUInt32LE(move(4)), u64 = () => b.readBigUInt64LE(move(8))
  const str = () => { const n = u32(), at = move(n); return b.toString('utf8', at, at + n) }
  const tok = (v) => {
    let s = ''
    for (; v > 0n; v /= 38n) s += '0123456789abcdefghijklmnopqrstuvwxyz_'[Number(v % 38n) - 1] ?? ''
    return s
  }
  const id = () => {
    const n = u8()
    if (n === 0xff) return '_nameless.' + u64().toString(16)
    return Array.from({ length: n }, () => tok(u64())).join('.')
  }
  const arr = (f) => () => Array.from({ length: u32() }, f)
  const skip = (n) => () => (move(n), null)
  const T = {
    0x01: str, 0x03: () => tok(u64()), 0x05: () => b.readFloatLE(move(4)), 0x07: skip(8), 0x09: skip(12), 0x11: skip(12), 0x17: skip(16), 0x19: skip(32),
    0x25: () => b.readInt32LE(move(4)), 0x27: u32, 0x29: () => b.readInt16LE(move(2)), 0x2b: () => b.readUInt16LE(move(2)),
    0x31: () => Number(b.readBigInt64LE(move(8))), 0x33: () => Number(u64()), 0x35: () => !!u8(), 0x39: id, 0x3b: id, 0x3d: id, 0x41: skip(8),
  }
  for (const k of Object.keys(T).map(Number)) T[k + 1] = arr(T[k])
  T[0x2f] = u32
  const structs = {}, all = {}
  while (o < b.length) {
    const t = u32()
    if (t === 0) {
      if (!u8()) break
      const sid = u32(), name = str(), fields = []
      for (let ft; (ft = u32()) !== 0;) {
        const f = { t: ft, n: str() }
        if (ft === 0x37) { f.ord = {}; for (let n = u32(); n--;) { const k = u32(); f.ord[k] = str() } }
        fields.push(f)
      }
      structs[sid] = { name, fields }
    } else {
      const s = structs[t]
      if (!s) throw new Error('bloque sin definición')
      const x = { _type: s.name, _id: id() }
      for (const f of s.fields) {
        if (f.t === 0x37) x[f.n] = f.ord[u32()]
        else if (T[f.t]) x[f.n] = T[f.t]()
        else throw new Error(`tipo 0x${f.t.toString(16)} desconocido en ${s.name}.${f.n}`)
      }
      all[x._id] = x
    }
  }
  return all
}

function driversFrom(all) {
  const blocks = Object.values(all)
  const player = blocks.find((x) => x._type === 'player')
  if (!player) return []
  const garages = blocks.filter((x) => x._type === 'garage')
  return (player.drivers ?? []).filter((d) => all[d]?._type === 'driver_ai').map((d) => {
    const x = all[d]
    const g = garages.find((g) => g.drivers.includes(d))
    const v = g && all[g.vehicles[g.drivers.indexOf(d)]]
    const data = (v?.accessories ?? []).map((a) => all[a]?.data_path).find((p) => /\/truck\/[^/]+\/data\.sii$/.test(p ?? ''))
    const job = all[x.driver_job]
    const place = (ref) => { const [, , company = '', city = ''] = (ref ?? '').split('.'); return { company, city } }
    const trips = (all[x.profit_log]?.stats_data ?? []).map((i) => all[i]).filter(Boolean)
    const sum = (f) => trips.reduce((s, t) => s + f(t), 0)
    return {
      id: d.replace('driver.', ''),
      garage: g ? g._id.replace('garage.', '') : x.hometown,
      city: x.current_city,
      truck: data ? data.split('/').at(-2) : '',
      plate: (v?.license_plate ?? '').replace(/<[^>]*>/g, '').split('|')[0].replace(/[.\s]+$/, ''),
      odometer: v?.odometer ?? 0,
      job: job?.cargo ? { cargo: job.cargo.replace('cargo.', ''), from: place(job.source_company), to: place(job.target_company), km: job.planned_distance_km } : null,
      trips: trips.length,
      km: sum((t) => t.distance),
      profit: sum((t) => t.revenue - t.wage - t.maintenance - t.fuel),
    }
  })
}

function subdirs(dir) {
  try { return fs.readdirSync(dir).map((n) => path.join(dir, n)) } catch { return [] }
}

function latestSave(game, documents) {
  const { app, folder } = GAMES[game]
  const steam = path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Steam', 'userdata')
  const roots = [...subdirs(steam).map((u) => path.join(u, app, 'remote', 'profiles')), path.join(documents, folder, 'profiles'), path.join(documents, folder, 'steam_profiles')]
  let best = null
  for (const file of roots.flatMap(subdirs).flatMap((p) => subdirs(path.join(p, 'save'))).map((s) => path.join(s, 'game.sii'))) {
    try {
      const t = fs.statSync(file).mtimeMs
      if (!best || t > best.t) best = { file, t }
    } catch { /* carpeta de guardado sin partida */ }
  }
  return best
}

async function listDrivers(game, documents) {
  if (!GAMES[game]) return { error: 'Juego no reconocido.' }
  const save = latestSave(game, documents)
  if (!save) return { error: `No encuentro ninguna partida guardada de ${game}.` }
  try {
    return { savedAt: save.t, drivers: driversFrom(parseSave(await fs.promises.readFile(save.file))) }
  } catch (e) {
    return { error: `No he podido leer la partida: ${e.message}` }
  }
}

module.exports = { parseSave, driversFrom, listDrivers }
