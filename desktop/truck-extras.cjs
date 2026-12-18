// Lo de camiones que solo puede hacer Windows: cartel sobre el juego, textos para OBS, arranque con el PC y abrir TruckersMP/HaulMP.
const fs = require('node:fs')
const path = require('node:path')

const POSITIONS = ['tl', 'tc', 'tr', 'bl', 'bc', 'br']
/** Los únicos archivos que se escriben: la página no elige nombres. */
const STREAM_FILES = ['speed', 'limit', 'game', 'truck', 'from', 'to', 'cargo', 'weight', 'distance', 'remaining', 'income', 'damage', 'all']
const LAUNCHERS = { truckersmp: /^truckersmp.*\.lnk$/i, haulmp: /^haulmp.*\.lnk$/i }

function cleanOverlay(data) {
  if (!data || !Array.isArray(data.lines)) return null
  const lines = data.lines.slice(0, 8).map((l) => String(l).slice(0, 160))
  return lines.length ? { pos: POSITIONS.includes(data.pos) ? data.pos : 'tc', lines } : null
}

function writeStream(dir, files) {
  fs.mkdirSync(dir, { recursive: true })
  for (const name of STREAM_FILES) fs.writeFileSync(path.join(dir, `${name}.txt`), String(files?.[name] ?? '').slice(0, 300))
}

/** El acceso directo del menú Inicio; el desinstalador no cuenta. */
function findShortcut(dirs, app) {
  if (!Object.hasOwn(LAUNCHERS, app)) return undefined
  for (const dir of dirs) {
    let entries
    try {
      entries = fs.readdirSync(dir, { recursive: true })
    } catch {
      continue
    }
    const hit = entries.find((f) => LAUNCHERS[app].test(path.basename(f)) && !/uninstall|desinstalar/i.test(path.basename(f)))
    if (hit) return path.join(dir, hit)
  }
  return undefined
}

const PAGE = `<!doctype html><meta charset="utf-8"><style>
html,body{margin:0;background:transparent;overflow:hidden;font:600 15px/1.45 'Segoe UI',sans-serif;color:#fff;user-select:none}
body{display:flex;height:100vh;justify-content:center;align-items:flex-start}
body[data-v=b]{align-items:flex-end}body[data-h=l]{justify-content:flex-start}body[data-h=r]{justify-content:flex-end}
div{margin:12px;padding:8px 14px;background:rgba(10,10,14,.78);border-radius:8px;white-space:pre;max-width:calc(100vw - 52px);overflow:hidden}
</style><body><div></div>`

/** Ventana transparente que no roba el foco ni los clics; se ve con el juego en ventana o sin bordes. */
function createOverlay(BrowserWindow, screen) {
  let win
  let ready = false
  let data = null
  let pos = ''
  const paint = () => {
    if (!win || win.isDestroyed() || !ready || !data) return
    // el texto va como dato (textContent), nunca como HTML
    const js = `document.body.dataset.v=${JSON.stringify(data.pos[0])};document.body.dataset.h=${JSON.stringify(data.pos[1])};document.querySelector('div').textContent=${JSON.stringify(data.lines.join('\n'))}`
    win.webContents.executeJavaScript(js).catch(() => undefined)
  }
  const place = () => {
    const { x, y, width, height } = screen.getPrimaryDisplay().bounds
    const w = 520
    const h = 210
    const left = data.pos[1] === 'l' ? x : data.pos[1] === 'r' ? x + width - w : x + Math.round((width - w) / 2)
    win.setBounds({ x: left, y: data.pos[0] === 't' ? y : y + height - h, width: w, height: h })
  }
  const destroy = () => {
    if (win && !win.isDestroyed()) win.destroy()
    win = undefined
    ready = false
    pos = ''
  }
  return {
    show(next) {
      data = next
      if (!data) return destroy()
      if (!win || win.isDestroyed()) {
        ready = false
        pos = ''
        win = new BrowserWindow({ show: false, frame: false, transparent: true, resizable: false, focusable: false, skipTaskbar: true, hasShadow: false, webPreferences: { sandbox: true } })
        win.setIgnoreMouseEvents(true)
        win.setAlwaysOnTop(true, 'screen-saver')
        win.webContents.once('did-finish-load', () => {
          ready = true
          paint()
          win.showInactive()
        })
        win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(PAGE)}`)
      }
      if (pos !== data.pos) {
        pos = data.pos
        place()
      }
      paint()
    },
    destroy,
  }
}

function startTruckExtras({ app, BrowserWindow, screen, shell, ipcMain }) {
  const overlay = createOverlay(BrowserWindow, screen)
  const streamDir = () => path.join(app.getPath('documents'), 'RaceLife', 'Directo')
  const startMenus = () => [app.getPath('appData'), process.env.ProgramData || 'C:\\ProgramData'].map((d) => path.join(d, 'Microsoft', 'Windows', 'Start Menu', 'Programs'))
  ipcMain.on('truck:overlay', (_e, data) => overlay.show(cleanOverlay(data)))
  ipcMain.on('truck:stream', (_e, files) => {
    try {
      writeStream(streamDir(), files)
    } catch (e) {
      console.error('textos del directo:', e)
    }
  })
  ipcMain.handle('truck:stream-open', async () => {
    fs.mkdirSync(streamDir(), { recursive: true })
    return !(await shell.openPath(streamDir()))
  })
  ipcMain.handle('truck:autostart', (_e, on) => {
    if (typeof on === 'boolean') app.setLoginItemSettings({ openAtLogin: on })
    return app.getLoginItemSettings().openAtLogin
  })
  ipcMain.handle('truck:launch', async (_e, name) => {
    const link = findShortcut(startMenus(), String(name))
    return !!link && !(await shell.openPath(link))
  })
  return { stop: () => overlay.destroy() }
}

module.exports = { startTruckExtras, cleanOverlay, writeStream, findShortcut, STREAM_FILES }
