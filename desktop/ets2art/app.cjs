// Lado de la app: genera los camiones de ETS2 en este PC, dibuja sus miniaturas y sirve los archivos.
const fs = require('node:fs')
const path = require('node:path')
const { BrowserWindow, ipcMain, utilityProcess, app } = require('electron')
const { steamLibraries } = require('../modfolders.cjs')

const artDir = () => path.join(app.getPath('userData'), 'juego')
const gameDir = () => steamLibraries().map((l) => path.join(l, 'steamapps', 'common', 'Euro Truck Simulator 2')).find((g) => fs.existsSync(path.join(g, 'def.scs')))
const extractor = () => (app.isPackaged ? path.join(process.resourcesPath, 'extractor', 'extractor.exe') : path.join(__dirname, '..', 'vendor', 'extractor', 'extractor.exe'))

/** El archivo que hay que servir para una ruta /juego/… que el instalador no trae. */
function artFile(dist, pathname) {
  if (!pathname.startsWith('/juego/')) return null
  if (pathname === '/juego/_3d/index.html') return path.join(dist, 'truck3d', 'index.html') // el visor es de RaceLife, no del juego
  const root = artDir(), file = path.normalize(path.join(root, decodeURIComponent(pathname.slice('/juego/'.length))))
  return file.startsWith(root + path.sep) ? file : null
}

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
        await win.loadURL('app://petrolapp/juego/_3d/index.html?t=' + encodeURIComponent(id))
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
  ipcMain.removeHandler('art:status')
  ipcMain.handle('art:status', () => ({ game: !!gameDir() }))
  ipcMain.removeHandler('art:generate')
  ipcMain.handle('art:generate', async (e) => {
    const game = gameDir()
    if (!game) return { error: 'No encuentro Euro Truck Simulator 2 en tus bibliotecas de Steam' }
    if (busy) return { error: 'Ya se está generando' }
    busy = true
    const out = artDir(), report = (m) => { if (!e.sender.isDestroyed()) e.sender.send('art:progress', m) }
    try {
      fs.rmSync(out, { recursive: true, force: true })
      const { camiones } = await run({ game, out, extractor: extractor() }, report)
      await thumbnails(camiones, out, report)
      return {}
    } catch (err) {
      return { error: err.message }
    } finally {
      busy = false
    }
  })
}

module.exports = { artFile, registerArt }
