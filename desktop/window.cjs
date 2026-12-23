// La ventana principal: recuerda su sitio y su tamaño, y no deja que la página se vaya a otra web.
const { BrowserWindow, screen, shell } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const HOME = 'app://petrolapp/'
const DEFAULT = { width: 1280, height: 800 }

/** Lo guardado, si todavía cae dentro de alguna pantalla (se puede haber desconectado un monitor). */
function savedBounds(file) {
  try {
    const { x, y, width, height, maximized } = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (![x, y, width, height].every(Number.isFinite) || width < 360 || height < 300) return DEFAULT
    const visible = screen.getAllDisplays().some(({ workArea: a }) => x + width > a.x + 80 && x < a.x + a.width - 80 && y >= a.y - 20 && y < a.y + a.height - 80)
    return visible ? { x, y, width, height, maximized: !!maximized } : DEFAULT
  } catch { return DEFAULT } // primera vez
}

function openExternal(url) {
  // openExternal lanza lo que Windows tenga asociado al esquema (file:, ms-msdt:…): solo los que usa la app
  if (/^(https?|mailto|steam):/i.test(url)) void shell.openExternal(url)
}

function createWindow({ icon, stateFile }) {
  const { maximized, ...bounds } = /** @type {any} */ (savedBounds(stateFile))
  const win = new BrowserWindow({
    ...bounds, minWidth: 360, backgroundColor: '#0b0b0f', title: 'RaceLife', icon, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), backgroundThrottling: false }, // la telemetría se sigue con el juego delante
  })
  if (maximized) win.maximize()
  win.on('close', () => {
    try { fs.writeFileSync(stateFile, JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() })) } catch { /* sin permiso: se abrirá como la primera vez */ }
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => {
    if (e.url.startsWith(HOME)) return
    e.preventDefault()
    openExternal(e.url)
  })
  // Comprobador de periféricos (Sesión): la propia app puede leer volantes, pedales y mandos; teclados y ratones ya los veta Chromium
  const ses = win.webContents.session
  ses.setDevicePermissionHandler((d) => d.deviceType === 'hid' && String(d.origin).startsWith('app://petrolapp'))
  // Un service worker de versiones antiguas seguiría sirviendo la app vieja: se borra él y la caché web (nunca IndexedDB ni los datos).
  // La «cachestorage» se queda: sin service worker no sirve nada viejo y guarda el modelo que quita fondos (44 MB).
  Promise.all([ses.clearStorageData({ storages: ['serviceworkers'] }), ses.clearCache()])
    .catch(() => undefined)
    .then(() => { if (!win.isDestroyed()) return win.loadURL(HOME) })
    .catch(() => undefined)
  return win
}

module.exports = { createWindow }
