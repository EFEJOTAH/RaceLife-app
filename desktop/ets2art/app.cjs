// Lado de la app: genera los camiones de ETS2 en este PC y dibuja sus miniaturas.
const fs = require('node:fs')
const path = require('node:path')
const { BrowserWindow, ipcMain, utilityProcess, app } = require('electron')
const { steamLibraries } = require('../modfolders.cjs')

const artDir = () => path.join(app.getPath('userData'), 'juego')
const nextDir = () => path.join(app.getPath('userData'), 'juego-nuevo') // donde se generan: los de antes no se tocan hasta que los nuevos están enteros
/** Las carpetas de lo generado, por su dirección dentro de la app (ver files.cjs). */
const artDirs = () => ({ '/juego/': artDir(), '/juego-nuevo/': nextDir() })
const gameDir = () => steamLibraries().map((l) => path.join(l, 'steamapps', 'common', 'Euro Truck Simulator 2')).find((g) => fs.existsSync(path.join(g, 'def.scs')))
const extractor = () => (app.isPackaged ? path.join(process.resourcesPath, 'extractor', 'extractor.exe') : path.join(__dirname, '..', 'vendor', 'extractor', 'extractor.exe'))

function run(data, onProgress) {
  return new Promise((resolve, reject) => {
    const child = utilityProcess.fork(path.join(__dirname, 'generate.cjs'))
    child.on('message', (m) => {
      if (m.result) resolve(m.result)
      else if (m.error) reject(new Error(m.error))
      else onProgress(m)
    })
    child.on('exit', () => reject(new Error('La generación se ha interrumpido')))
    child.postMessage(data)
  })
}

/** Las miniaturas salen del mismo visor 3D, dibujado en una ventana que no se ve. */
async function thumbnails(ids, out, onProgress) {
  const win = new BrowserWindow({ show: false, width: 640, height: 512, useContentSize: true, webPreferences: { backgroundThrottling: false } })
  fs.mkdirSync(path.join(out, 'render'), { recursive: true })
  try {
    for (const [n, id] of ids.entries()) {
      onProgress({ what: 'Miniaturas', pct: Math.round(100 * n / ids.length) })
      try {
        await win.loadURL('app://petrolapp/juego-nuevo/_3d/index.html?t=' + encodeURIComponent(id))
        const url = await win.webContents.executeJavaScript('new Promise((ok, no) => { let n = 0; const t = setInterval(() => { if (window.shot) { clearInterval(t); ok(window.shot()) } else if (++n > 300) { clearInterval(t); no(new Error("sin imagen")) } }, 100) })')
        fs.writeFileSync(path.join(out, 'render', id + '.webp'), Buffer.from(url.split(',')[1], 'base64'))
      } catch { /* un camión sin miniatura no estropea el resto */ }
    }
  } finally {
    win.destroy()
  }
}

let busy = false
function registerArt() {
  ipcMain.handle('art:status', () => ({ game: !!gameDir() }))
  ipcMain.handle('art:generate', async (e) => {
    const game = gameDir()
    if (!game) return { error: 'No encuentro Euro Truck Simulator 2 en tus bibliotecas de Steam' }
    if (busy) return { error: 'Ya se está generando' }
    busy = true
    const out = nextDir(), report = (m) => { if (!e.sender.isDestroyed()) e.sender.send('art:progress', m) }
    try {
      fs.rmSync(out, { recursive: true, force: true })
      const { camiones } = await run({ game, out, extractor: extractor() }, report)
      await thumbnails(camiones, out, report)
      fs.rmSync(artDir(), { recursive: true, force: true })
      fs.renameSync(out, artDir())
      return {}
    } catch (err) {
      fs.rmSync(out, { recursive: true, force: true, maxRetries: 3 })
      return { error: err.message }
    } finally {
      busy = false
    }
  })
}

module.exports = { artDirs, registerArt }
