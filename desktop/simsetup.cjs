// Activa la telemetría en los ajustes del propio juego para que «Sincronizar» no pida tocar nada.
// Solo BeamNG: es el único cuyo archivo y claves se conocen (lua/ge/extensions/core/settings.lua del juego).
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

function beamngSettings(localAppData, documents) {
  const roots = [path.join(localAppData, 'BeamNG', 'BeamNG.drive'), path.join(localAppData, 'BeamNG.drive'), path.join(documents, 'BeamNG.drive')]
  const found = []
  for (const root of roots) {
    let subs = []
    try { subs = fs.readdirSync(root) } catch { continue }
    for (const dir of [root, ...subs.map((s) => path.join(root, s))]) {
      const file = path.join(dir, 'settings', 'settings.json')
      try { found.push({ file, at: fs.statSync(file).mtimeMs }) } catch { /* ahí no */ }
    }
  }
  return found.sort((a, b) => b.at - a.at)[0]?.file
}

const isRunning = () => {
  try { return /BeamNG\.drive/i.test(execFileSync('tasklist', ['/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true })) } catch { return false }
}

const WANT = { outgauge: 4444, motionSim: 4445 }

/** 'done' lo acaba de activar · 'already' ya estaba · 'running' hay que cerrar el juego · 'other' lo usa otro programa · 'missing' no hay ajustes */
function setupBeamng(file, running = isRunning) {
  if (!file) return 'missing'
  let s
  try { s = JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return 'missing' }
  const next = { ...s }
  for (const [name, port] of Object.entries(WANT)) {
    const k = 'protocols_' + name + '_'
    // si ya lo tiene encendido hacia otro sitio (SimHub, un volante…), no se le quita
    if (s[k + 'enabled'] && s[k + 'port'] !== undefined && Number(s[k + 'port']) !== port) return 'other'
    Object.assign(next, { [k + 'enabled']: true, [k + 'address']: '127.0.0.1', [k + 'port']: port })
  }
  if (Object.keys(next).every((k) => next[k] === s[k])) return 'already'
  if (running()) return 'running' // el juego reescribe sus ajustes al cerrarse
  if (!fs.existsSync(file + '.racelife-bak')) fs.copyFileSync(file, file + '.racelife-bak')
  fs.writeFileSync(file + '.tmp', JSON.stringify(next, null, 2))
  fs.renameSync(file + '.tmp', file)
  return 'done'
}

module.exports = { beamngSettings, setupBeamng }

if (require.main === module) {
  const assert = require('node:assert')
  const f = path.join(fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'simsetup-')), 'settings.json')
  fs.writeFileSync(f, JSON.stringify({ otra: 1 }))
  assert.equal(setupBeamng(f, () => true), 'running')
  assert.equal(setupBeamng(f, () => false), 'done')
  assert.equal(JSON.parse(fs.readFileSync(f, 'utf8')).otra, 1)
  assert.equal(setupBeamng(f, () => false), 'already')
  fs.writeFileSync(f, JSON.stringify({ protocols_outgauge_enabled: true, protocols_outgauge_port: 9999 }))
  assert.equal(setupBeamng(f, () => false), 'other')
  assert.equal(setupBeamng(undefined), 'missing')
  fs.rmSync(path.dirname(f), { recursive: true })
  console.log('simsetup ok')
}
