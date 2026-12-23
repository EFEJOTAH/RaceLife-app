// Los programas de volantes, pedales y pantallas instalados en este PC, según la lista de programas de Windows.
const { execFile } = require('node:child_process')
const { existsSync } = require('node:fs')
const path = require('node:path')

const HIVES = ['HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall', 'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall']
const KNOWN = /^(moza pit house|simhub version|thrustmaster (?!.*driver package)|fanatec|fanalab|simucube|simpro manager|logitech g hub|asetek.*race ?hub|racehub|cammus|heusinkveld|smartcontrol|vrs |conspit|pxn |wheel ?wizard|cube controls|sim racing studio|buttkicker|haptic connect)/i

/** Lo que imprime `reg query … /s`: bloques con la clave y debajo «nombre  tipo  valor». */
function parsePrograms(text) {
  return text.split(/\r?\n(?=HKEY_)/).flatMap((block) => {
    const value = (name) => block.match(new RegExp(`^\\s+${name}\\s+REG_\\w+\\s+(.+?)\\s*$`, 'm'))?.[1]
    const name = value('DisplayName')
    if (!name || !KNOWN.test(name)) return []
    const icon = value('DisplayIcon')?.replace(/^"|"?(,-?\d+)?$/g, '')
    return [{ name: name.replace(/ version [\d.]+$/i, ''), version: value('DisplayVersion'), icon, dir: value('InstallLocation')?.replace(/^"|"$/g, '') }]
  })
}
const query = (hive) => new Promise((ok) => execFile('reg', ['query', hive, '/s'], { windowsHide: true, maxBuffer: 64e6 }, (_e, out) => ok(out || '')))

async function gearPrograms() {
  const found = (await Promise.all(HIVES.map(query))).flatMap(parsePrograms)
  return [...new Map(found.map((p) => [p.name, p])).values()].map((p) => {
    const inside = p.dir ? [`${p.name}.exe`, `bin/${p.name}.exe`, 'SimHubWPF.exe'].map((f) => path.join(p.dir, f)) : []
    // el icono de la lista de Windows suele ser el del programa, pero a veces es el del desinstalador
    const exe = [...inside, p.icon].find((f) => f && /\.exe$/i.test(f) && !/unins|setup|maintenance/i.test(path.basename(f)) && existsSync(f))
    return { name: p.name, version: p.version, exe }
  })
}
module.exports = { gearPrograms, parsePrograms }
