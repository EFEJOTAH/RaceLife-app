// Certificado HTTPS del servidor de la red local (lo crea cert.ps1 con PowerShell). Se reutiliza mientras no cambie la dirección del PC.
const { spawn } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs')

const PASS = 'petrol'
const MAX_AGE_MS = 300 * 24 * 3600 * 1000 // se renueva antes de que caduque (dura 397 días); la entidad de certificación no cambia

/** Devuelve { pfx, passphrase } o undefined si no se pudo crear (entonces el servidor funciona sin HTTPS). */
function ensureCert(dir, names, ips) {
  const key = `${names.join(',')}|${ips.join(',')}`
  const pfx = path.join(dir, 'server.pfx')
  const stamp = path.join(dir, 'names.txt')
  try {
    if (fs.readFileSync(stamp, 'utf8') === key && Date.now() - fs.statSync(pfx).mtimeMs < MAX_AGE_MS) return Promise.resolve({ pfx: fs.readFileSync(pfx), passphrase: PASS })
  } catch { /* primera vez o cambió algo: se crea de nuevo */ }
  return new Promise((resolve) => {
    fs.mkdirSync(dir, { recursive: true })
    const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'cert.ps1'), '-Dir', dir, '-Names', names.join(','), '-Ips', ips.join(',')]
    const proc = spawn('powershell.exe', args, { windowsHide: true })
    const timer = setTimeout(() => { proc.kill(); resolve(undefined) }, 90_000)
    proc.on('error', () => { clearTimeout(timer); resolve(undefined) })
    proc.on('exit', (code) => {
      clearTimeout(timer)
      if (code !== 0) return resolve(undefined)
      try {
        fs.writeFileSync(stamp, key)
        resolve({ pfx: fs.readFileSync(pfx), passphrase: PASS })
      } catch { resolve(undefined) }
    })
  })
}

module.exports = { ensureCert }
