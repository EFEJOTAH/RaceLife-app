// RaceLife para Windows: abre la ventana, sirve la app web y arranca cada parte (telemetría, móvil, juegos, camiones y coach).
const { app, BrowserWindow, ipcMain, Menu, net, protocol, screen, shell } = require('electron')
const path = require('node:path')
const { createFinder, respond } = require('./files.cjs')
const { createWindow } = require('./window.cjs')
const { artDirs, registerArt } = require('./ets2art/app.cjs')
const { startTelemetry } = require('./telemetry.cjs')
const { startGt7 } = require('./gt7.cjs')
const { startLan } = require('./lan.cjs')
const { registerGames } = require('./games.cjs')
const { startCoach } = require('./coach.cjs')
const { startTruckExtras } = require('./truck-extras.cjs')
const { beamngSettings, setupBeamng } = require('./simsetup.cjs')

const DIST = app.isPackaged ? path.join(process.resourcesPath, 'app-dist') : path.join(__dirname, '..', 'app', 'dist')
const SYNC_MS = 120_000

// Los datos viven en la carpeta que ya tenías (%APPDATA%\PetrolApp): se fija aquí para que cambiar el nombre de la app no deje la base de datos vacía.
// RACELIFE_DATA la cambia en las pruebas, que así nunca tocan tus datos.
app.setPath('userData', process.env.RACELIFE_DATA || path.join(app.getPath('appData'), 'PetrolApp'))
// El mismo identificador que el acceso directo del instalador: sin él Windows no enseña las notificaciones de la app.
app.setAppUserModelId('local.racelife.desktop')
// La app web se sirve con un esquema propio: así IndexedDB (tus datos) tiene un origen fijo.
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }])
// La app anima aunque Windows tenga «Efectos de animación» desactivados (lo pidió su dueño); el fondo se para al perder el foco.
app.commandLine.appendSwitch('force-prefers-no-reduced-motion')

/** @type {BrowserWindow | undefined} */
let win
// Una sola RaceLife a la vez: con dos abiertas, cada una leería el juego y hablaría por su cuenta.
if (!app.requestSingleInstanceLock()) app.exit()
app.on('second-instance', () => {
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.focus()
})

/** El iPhone manda su copia, la página de esta ventana la combina y devuelve la suya. */
function askPage(send) {
  let last = 0
  const waiting = new Map()
  ipcMain.on('sync:reply', (_e, id, out) => waiting.get(id)?.(out))
  return (channel, bytes, ms = SYNC_MS) => new Promise((resolve, reject) => {
    const id = ++last
    const finish = (out) => {
      clearTimeout(timer)
      waiting.delete(id)
      if (out) resolve(out)
      else reject(new Error('La app no pudo combinar los datos'))
    }
    const timer = setTimeout(finish, ms)
    waiting.set(id, finish)
    send(channel, { id, bytes })
  })
}

app.whenReady().then(() => {
  const find = createFinder(DIST, artDirs())
  protocol.handle('app', (req) => respond(find, req.url, net))
  Menu.setApplicationMenu(null)
  const window = win = createWindow({ icon: path.join(app.isPackaged ? process.resourcesPath : __dirname, 'icon.ico'), stateFile: path.join(app.getPath('userData'), 'window.json') })
  const send = (channel, data) => { if (!window.isDestroyed()) window.webContents.send(channel, data) }

  const games = registerGames(window)
  registerArt()
  const telemetry = startTelemetry(send, games.rbr)
  // botón «Sincronizar» de Ajustes: reconecta las fuentes de un simulador
  ipcMain.handle('telemetry:sync', (_e, ids) => telemetry.restart(Array.isArray(ids) ? ids.map(String) : []))
  ipcMain.handle('telemetry:setup', () => setupBeamng(beamngSettings(process.env.LOCALAPPDATA || '', app.getPath('documents'))))
  // Gran Turismo 7 necesita la IP de la consola: la página la manda al arrancar y cuando se cambia en Ajustes
  const gt7 = startGt7((e) => send('telemetry:event', e))
  ipcMain.on('gt7:ip', (_e, ip) => gt7.setIp(ip))
  const ask = askPage(send)
  const coach = startCoach()
  const lan = startLan({ find, dataDir: app.getPath('userData'), sync: (bytes) => ask('sync:incoming', bytes), live: () => ask('live:ask', undefined, 3000), say: coach.say })
  ipcMain.handle('lan:info', () => lan.info())
  const truck = startTruckExtras({ app, BrowserWindow, screen, shell, ipcMain })
  // los carteles sobre el juego son otras ventanas: hay que cerrarlas para que la app termine
  window.on('closed', () => { win = undefined; for (const part of [telemetry, gt7, lan, truck, coach]) part.stop() })
})

app.on('window-all-closed', () => app.quit())
