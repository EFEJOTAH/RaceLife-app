const { app, BrowserWindow, protocol, net, Menu, shell, ipcMain, dialog, nativeImage, desktopCapturer } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { unpacked } = require('./models.cjs')
const { artFile, registerArt } = require('./ets2art/app.cjs')
const { pathToFileURL } = require('node:url')
const { startTelemetry } = require('./telemetry.cjs')
const { startGt7 } = require('./gt7.cjs')
const { startTruckExtras } = require('./truck-extras.cjs')
const { installTrack, listTracks, trackPath } = require('./tracks.cjs')
const { startLan } = require('./lan.cjs')
const images = require('./images.cjs')
const { carList, carPhoto, lmuCars } = require('./carphotos.cjs')
const { findFolder, saveChosen, rbrRoot, steamLibraries } = require('./modfolders.cjs')
const { createAcr } = require('./acr.cjs')
const { readMoza } = require('./moza.cjs')
const { startCoachOverlay } = require('./coach-overlay.cjs')
const { createVoice } = require('./coach-voice.cjs')

// La app web se sirve desde su propia carpeta `dist` con un esquema propio: así IndexedDB (tus datos) tiene un origen fijo.
const DIST = app.isPackaged ? path.join(process.resourcesPath, 'app-dist') : path.join(__dirname, '..', 'app', 'dist')

// Los datos viven en la carpeta que ya tenías (%APPDATA%PetrolApp): se fija aquí para que cambiar el nombre de la app no deje la base de datos vacía.
app.setPath('userData', path.join(app.getPath('appData'), 'PetrolApp'))
// El mismo identificador que el acceso directo del instalador: sin él Windows no enseña las notificaciones de la app.
app.setAppUserModelId('local.racelife.desktop')

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
])

// La app anima aunque Windows tenga «Efectos de animación» desactivados (lo pidió su dueño); el fondo se para al perder el foco.
app.commandLine.appendSwitch('force-prefers-no-reduced-motion')

// Una sola RaceLife a la vez: con dos abiertas, cada una leería el juego y hablaría por su cuenta.
if (!app.requestSingleInstanceLock()) app.exit()
app.on('second-instance', () => {
  const w = BrowserWindow.getAllWindows().find((x) => x.getTitle().includes('RaceLife')) ?? BrowserWindow.getAllWindows()[0]
  if (!w) return
  if (w.isMinimized()) w.restore()
  w.focus()
})

app.whenReady().then(() => {
  protocol.handle('app', async (req) => {
    const { pathname } = new URL(req.url)
    // El service worker de la versión web no existe en el esquema app:// (los archivos ya son locales): sin esto da un error en cada arranque.
    if (pathname === '/registerSW.js') return new Response('', { headers: { 'content-type': 'text/javascript' } })
    const file = path.normalize(path.join(DIST, decodeURIComponent(pathname === '/' ? '/index.html' : pathname)))
    if (!file.startsWith(DIST + path.sep)) return new Response('Prohibido', { status: 403 })
    const model = await unpacked(file)
    if (model) return model
    // lo de ETS2 que no venga instalado sale de lo generado en este PC
    const made = !fs.existsSync(file) && artFile(DIST, pathname)
    return net.fetch(pathToFileURL(made || file).toString())
  })
  Menu.setApplicationMenu(null)
  const win = new BrowserWindow({ width: 1280, height: 800, minWidth: 360, backgroundColor: '#0b0b0f', title: 'RaceLife', icon: path.join(process.resourcesPath || __dirname, 'icon.ico'), autoHideMenuBar: true, webPreferences: { preload: path.join(__dirname, 'preload.cjs'), backgroundThrottling: false } }) // la telemetría se sigue con el juego delante
  win.webContents.setWindowOpenHandler(({ url }) => {
    // openExternal lanza lo que Windows tenga asociado al esquema (file:, ms-msdt:…): solo los que usa la app
    if (/^(https?|mailto|steam):/i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  // Un service worker de versiones antiguas seguiría sirviendo la app vieja: se borra él y la caché web (nunca IndexedDB ni los datos).
  // La «cachestorage» se queda: sin service worker no sirve nada viejo y guarda el modelo que quita fondos (44 MB).
  const ses = win.webContents.session
  // Comprobador de periféricos (Sesión): la propia app puede leer volantes, pedales y mandos; teclados y ratones ya los veta Chromium
  ses.setDevicePermissionHandler((d) => d.deviceType === 'hid' && String(d.origin).startsWith('app://petrolapp'))
  registerArt()
  ipcMain.removeHandler('moza:read')
  ipcMain.handle('moza:read', () => {
    try {
      return readMoza(path.join(process.env['ProgramFiles(x86)'] || 'C:/Program Files (x86)', 'MOZA Pit House', 'bin'), path.join(app.getPath('documents'), 'MOZA Pit House'))
    } catch {
      return null // sin Pit House, o una versión que guarda las cosas de otra forma
    }
  })
  Promise.all([ses.clearStorageData({ storages: ['serviceworkers'] }), ses.clearCache()])
    .catch(() => undefined)
    .then(() => win.loadURL('app://petrolapp/'))
  const send = (channel, data) => { if (!win.isDestroyed()) win.webContents.send(channel, data) }
  const chosenFile = path.join(app.getPath('userData'), 'mod-folders.json')
  const modDirs = () => ({ home: app.getPath('home'), documents: app.getPath('documents'), localAppData: process.env.LOCALAPPDATA || '' })
  const stop = startTelemetry(send, () => rbrRoot(chosenFile, modDirs()))
  // Gran Turismo 7 necesita la IP de la consola: la página la manda al arrancar y cuando se cambia en Ajustes
  const gt7 = startGt7((e) => send('telemetry:event', e))
  ipcMain.on('gt7:ip', (_e, ip) => gt7.setIp(ip))
  // botón «Sincronizar» de Ajustes: reconecta las fuentes de un simulador
  ipcMain.handle('telemetry:sync', (_e, ids) => stop.restart(Array.isArray(ids) ? ids.map(String) : []))
  ipcMain.handle('telemetry:setup', () => {
    const { beamngSettings, setupBeamng } = require('./simsetup.cjs')
    return setupBeamng(beamngSettings(process.env.LOCALAPPDATA || '', app.getPath('documents')))
  })
  // El iPhone abre la app desde el PC y sincroniza: la copia que manda la combina la página de esta ventana, que devuelve la suya
  let syncId = 0
  const lan = startLan({
    dist: DIST,
    dataDir: app.getPath('userData'),
    sync: (bytes) => new Promise((resolve, reject) => {
      const id = ++syncId
      const timer = setTimeout(() => { ipcMain.removeListener('sync:reply', onReply); reject(new Error('timeout')) }, 120_000)
      const onReply = (_e, rid, out) => {
        if (rid !== id) return
        clearTimeout(timer)
        ipcMain.removeListener('sync:reply', onReply)
        out ? resolve(out) : reject(new Error('fallo'))
      }
      ipcMain.on('sync:reply', onReply)
      send('sync:incoming', { id, bytes })
    }),
  })
  ipcMain.handle('lan:info', () => lan.info())
  ipcMain.removeHandler('truck:drivers')
  ipcMain.handle('truck:drivers', (_e, game) => require('./drivers.cjs').listDrivers(String(game), app.getPath('documents')))
  // fotos de circuitos: la página pide buscar y descargar imágenes (aquí no hay límites de CORS)
  ipcMain.handle('img:search', (_e, q) => images.search(q))
  ipcMain.handle('img:fetch', (_e, url) => images.fetchImage(url))
  // fotos de coches que traen los juegos (Assetto Corsa, RallySimFans y Le Mans Ultimate)
  const steamGame = (name) => steamLibraries().map((l) => path.join(l, 'steamapps', 'common', name)).find((d) => require('node:fs').existsSync(d))
  const gameRoot = (game) => (/^rbr(tracks)?$/.test(game) ? rbrRoot(chosenFile, modDirs()) : /^ac(tracks)?$/.test(game) ? findFolder('ac', chosenFile, modDirs()) : /^lmu(tracks)?$/.test(game) ? steamGame('Le Mans Ultimate') : undefined)
  ipcMain.handle('car:list', (_e, game) => (game === 'lmu' ? lmuCars(path.join(app.getPath('userData'), 'lmu-cars.json')) : carList(game, gameRoot(game)).map(({ id, name }) => ({ id, name }))))
  ipcMain.handle('car:photo', (_e, game, id) => {
    const photo = carPhoto(game, gameRoot(game), id)
    // la app pinta los PNG como coches sin fondo: las imágenes de circuitos van en JPEG
    return photo?.mime === 'image/png' ? { bytes: nativeImage.createFromBuffer(photo.bytes).toJPEG(88), mime: 'image/jpeg' } : photo
  })
  ipcMain.handle('mods:open', async (_e, id) => {
    const dir = findFolder(String(id), chosenFile, modDirs())
    return dir && !(await shell.openPath(dir)) ? dir : null
  })
  // Elegir la carpeta a mano (si no se encuentra sola o no es la buena): la ruta sale del diálogo de Windows, no de la página
  ipcMain.handle('mods:pick', async (_e, id) => {
    const res = await dialog.showOpenDialog(win, { title: 'Elige la carpeta de mods', properties: ['openDirectory'] })
    const dir = res.canceled ? undefined : res.filePaths[0]
    if (!dir || !saveChosen(chosenFile, String(id), dir)) return null
    return (await shell.openPath(dir)) ? null : dir
  })
  // Tramos creados en RaceLife: siempre dentro de la carpeta de Assetto Corsa que encuentra el programa
  const acContent = () => findFolder('ac', chosenFile, modDirs())
  ipcMain.handle('track:install', (_e, id, files) => installTrack(acContent(), String(id), files))
  ipcMain.handle('track:list', () => listTracks(acContent()))
  ipcMain.handle('track:open', async (_e, id) => {
    const dir = trackPath(acContent(), String(id))
    return !!dir && !(await shell.openPath(dir))
  })
  ipcMain.handle('track:remove', async (_e, id) => {
    const dir = trackPath(acContent(), String(id))
    if (!dir) return false
    await shell.trashItem(dir) // a la papelera, se puede recuperar
    return true
  })
  // Tramos en AC Rally: las herramientas están en la carpeta del usuario y el mod va a la de su perfil
  const acr = () => createAcr({
    root: path.join(app.getPath('home'), 'RaceLife-acr'),
    game: steamLibraries().map((l) => path.join(l, 'steamapps', 'common', 'Assetto Corsa Rally')).find((d) => require('node:fs').existsSync(d)) ?? '',
    paks: path.join(modDirs().localAppData, 'acr', 'Saved', 'Paks'),
  })
  // de uno en uno: todos comparten la carpeta de trabajo
  let acrQueue = Promise.resolve()
  const queued = (work) => (acrQueue = acrQueue.then(work, work))
  ipcMain.handle('acr:check', () => acr().missing() ?? '')
  ipcMain.handle('acr:list', () => acr().list())
  ipcMain.handle('acr:install', (e, id, name, stageJson, collision, objects) => queued(() => acr().install(String(id), name, stageJson, collision, objects, (step) => e.sender.send('acr:step', step))))
  ipcMain.handle('acr:remove', (_e, id) => queued(() => acr().remove(String(id))))
  // el cartel de camiones es otra ventana: hay que cerrarla para que la app termine
  const truck = startTruckExtras({ app, BrowserWindow, screen: require('electron').screen, shell, ipcMain })
  const coachOverlay = startCoachOverlay({ BrowserWindow, screen: require('electron').screen, ipcMain })
  const voice = createVoice([path.join(process.resourcesPath || __dirname, 'voz'), path.join(__dirname, 'voz')])
  ipcMain.handle('coach:say', (_e, text, id) => voice.say(text, id))
  ipcMain.on('coach:cancel', () => voice.cancel())
  // dictado sin internet: el WAV del micro pasa por el reconocedor de voz de Windows en español
  ipcMain.handle('coach:listen', (_e, wav) => new Promise((resolve) => {
    const fs = require('node:fs'), os = require('node:os')
    const file = path.join(os.tmpdir(), `racelife-${Date.now()}.wav`)
    try { fs.writeFileSync(file, Buffer.from(wav)) } catch { return resolve({ error: 'No pude guardar el audio.' }) }
    require('node:child_process').execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'listen.ps1'), file], { windowsHide: true, timeout: 25000, encoding: 'utf8' }, (err, out, errOut) => {
      fs.rm(file, { force: true }, () => {})
      if (/SIN_RECONOCEDOR/.test(errOut || '')) return resolve({ error: 'Windows no tiene el reconocedor de voz en español. Instálalo en Configuración, Hora e idioma, Voz.' })
      if (err) return resolve({ error: 'No pude oírte.' })
      resolve({ text: String(out || '').trim() })
    })
  }))
  // cámara a bordo: solo la ventana del juego, nunca la pantalla; si no se encuentra, no se graba
  ipcMain.handle('coach:screen', async (_e, game) => {
    const plain = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '')
    const name = plain(game)
    if (!name) return null
    const sources = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } })
    const win = sources.find((s) => plain(s.name) === name) ||
      sources.find((s) => plain(s.name).startsWith(name) && !/vivaldi|chrome|edge|firefox|opera|brave|youtube|discord|racelife/i.test(s.name))
    return win?.id ?? null
  })
  win.on('closed', () => { stop(); gt7.stop(); lan.stop(); truck.stop(); coachOverlay.stop(); voice.stop() })
})

app.on('window-all-closed', () => app.quit())
