// Lo que la página puede pedir sobre los juegos instalados: mods, fotos de coches, tramos y partidas. Manda ids, nunca rutas.
const { app, dialog, ipcMain, nativeImage, shell } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const images = require('./images.cjs')
const { carList, carPhoto, lmuCars, teamCars } = require('./carphotos.cjs')
const { findFolder, saveChosen, rbrRoot, steamLibraries } = require('./modfolders.cjs')
const { installTrack, listTracks, trackPath } = require('./tracks.cjs')
const { createAcr } = require('./acr.cjs')
const { gearPrograms } = require('./gear.cjs')
const { readMoza } = require('./moza.cjs')
const { listDrivers } = require('./drivers.cjs')

const opened = async (dir) => !(await shell.openPath(dir)) // openPath devuelve el error, o '' si se abrió

/** Devuelve { rbr }: la carpeta de Richard Burns Rally, que también necesita la telemetría. */
function registerGames(win) {
  const data = (name) => path.join(app.getPath('userData'), name)
  const chosen = data('mod-folders.json')
  const dirs = () => ({ home: app.getPath('home'), documents: app.getPath('documents'), localAppData: process.env.LOCALAPPDATA || '' })
  const steamGame = (name) => steamLibraries().map((l) => path.join(l, 'steamapps', 'common', name)).find((d) => fs.existsSync(d))
  const rbr = () => rbrRoot(chosen, dirs())
  const acContent = () => findFolder('ac', chosen, dirs())

  // ── Carpetas de mods ──
  ipcMain.handle('mods:open', async (_e, id) => {
    const dir = findFolder(String(id), chosen, dirs())
    return dir && (await opened(dir)) ? dir : null
  })
  // Elegirla a mano (si no se encuentra sola o no es la buena): la ruta sale del diálogo de Windows, no de la página
  ipcMain.handle('mods:pick', async (_e, id) => {
    const res = await dialog.showOpenDialog(win, { title: 'Elige la carpeta de mods', properties: ['openDirectory'] })
    const dir = res.canceled ? undefined : res.filePaths[0]
    return dir && saveChosen(chosen, String(id), dir) && (await opened(dir)) ? dir : null
  })

  // ── Fotos: las que traen los juegos y las de internet (aquí no hay límites de CORS) ──
  const photoRoot = (game) => {
    if (/^rbr(tracks)?$/.test(game)) return rbr()
    if (/^ac(tracks)?$/.test(game)) return acContent()
    if (/^lmu(tracks)?$/.test(game)) return steamGame('Le Mans Ultimate')
    return undefined
  }
  ipcMain.handle('car:list', async (_e, game) => {
    // aquí el juego llama a cada coche por su equipo: primero los que se sabe de qué modelo son (`name` es el modelo)
    const teams = game === 'lmu' || game === 'rf2' ? (await teamCars(steamGame(game === 'lmu' ? 'Le Mans Ultimate' : 'rFactor 2'))).map((c) => ({ id: c.id, name: c.model, team: c.name })) : []
    if (game === 'rf2') return teams
    if (game === 'lmu') return [...teams, ...(await lmuCars(data('lmu-cars.json')))]
    return carList(game, photoRoot(game)).map(({ id, name }) => ({ id, name }))
  })
  ipcMain.handle('car:photo', (_e, game, id) => {
    const photo = carPhoto(game, photoRoot(game), id)
    // la app pinta los PNG como coches sin fondo: las imágenes de circuitos van en JPEG
    return photo?.mime === 'image/png' ? { bytes: nativeImage.createFromBuffer(photo.bytes).toJPEG(88), mime: 'image/jpeg' } : photo
  })
  ipcMain.handle('img:search', (_e, q) => images.search(q))
  ipcMain.handle('img:fetch', (_e, url) => images.fetchImage(url))

  // ── Tramos en Assetto Corsa ──
  ipcMain.handle('track:install', (_e, id, files) => installTrack(acContent(), String(id), files))
  ipcMain.handle('track:list', () => listTracks(acContent()))
  ipcMain.handle('track:open', (_e, id) => {
    const dir = trackPath(acContent(), String(id))
    return dir ? opened(dir) : false
  })
  ipcMain.handle('track:remove', async (_e, id) => {
    const dir = trackPath(acContent(), String(id))
    if (!dir) return false
    await shell.trashItem(dir) // a la papelera, se puede recuperar
    return true
  })

  // ── Tramos en AC Rally: las herramientas están en la carpeta del usuario y el mod va a la de su perfil ──
  const acr = () => createAcr({ root: path.join(app.getPath('home'), 'RaceLife-acr'), game: steamGame('Assetto Corsa Rally') ?? '', paks: path.join(dirs().localAppData, 'acr', 'Saved', 'Paks') })
  let last = Promise.resolve()
  const queued = (work) => (last = last.then(work, work)) // de uno en uno: todos comparten la carpeta de trabajo
  ipcMain.handle('acr:check', () => acr().missing() ?? '')
  ipcMain.handle('acr:list', () => acr().list())
  ipcMain.handle('acr:install', (e, id, name, stage, collision, objects) => queued(() => acr().install(String(id), name, stage, collision, objects, (step) => { if (!e.sender.isDestroyed()) e.sender.send('acr:step', step) })))
  ipcMain.handle('acr:remove', (_e, id) => queued(() => acr().remove(String(id))))

  // ── Partidas de camiones y equipo MOZA (solo lectura) ──
  ipcMain.handle('truck:drivers', (_e, game) => listDrivers(String(game), app.getPath('documents')))
  ipcMain.handle('moza:read', () => {
    try {
      return readMoza(path.join(process.env['ProgramFiles(x86)'] || 'C:/Program Files (x86)', 'MOZA Pit House', 'bin'), path.join(app.getPath('documents'), 'MOZA Pit House'), path.join(dirs().localAppData, 'MOZA Pit House'))
    } catch {
      return null // sin Pit House, o una versión que guarda las cosas de otra forma
    }
  })
  ipcMain.handle('gear:programs', async () => (await gearPrograms()).map(({ name, version, exe }) => ({ name, version, canOpen: !!exe })))
  ipcMain.handle('gear:open', async (_e, name) => {
    const program = (await gearPrograms()).find((p) => p.name === name && p.exe)
    return !!program && opened(program.exe)
  })
  return { rbr }
}

module.exports = { registerGames }
