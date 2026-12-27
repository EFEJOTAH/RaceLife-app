// El ingeniero: su voz, el dictado sin internet y qué ventana graba la cámara a bordo.
const { desktopCapturer, ipcMain } = require('electron')
const { execFile } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createVoice } = require('./coach-voice.cjs')

/** El WAV del micro pasa por el reconocedor de voz de Windows en español: { text } o { error }. */
async function listen(wav) {
  const file = path.join(os.tmpdir(), `racelife-${process.pid}-${Date.now()}.wav`)
  try { await fs.promises.writeFile(file, Buffer.from(wav)) } catch { return { error: 'No pude guardar el audio.' } }
  const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'listen.ps1'), file]
  return new Promise((resolve) => {
    execFile('powershell.exe', args, { windowsHide: true, timeout: 25000, encoding: 'utf8' }, (err, out, errOut) => {
      fs.rm(file, { force: true }, () => {})
      if (/SIN_RECONOCEDOR/.test(errOut || '')) resolve({ error: 'Windows no tiene el reconocedor de voz en español. Instálalo en Configuración, Hora e idioma, Voz.' })
      else resolve(err ? { error: 'No pude oírte.' } : { text: String(out || '').trim() })
    })
  })
}

const plain = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '')
/** Solo la ventana del juego, nunca la pantalla; si no se encuentra, no se graba. */
async function gameWindow(game) {
  const name = plain(game)
  if (!name) return null
  const windows = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } })
  const found = windows.find((s) => plain(s.name) === name)
    ?? windows.find((s) => plain(s.name).startsWith(name) && !/vivaldi|chrome|edge|firefox|opera|brave|youtube|discord|racelife/i.test(s.name))
  return found?.id ?? null
}

function startCoach() {
  const voice = createVoice([path.join(process.resourcesPath || __dirname, 'voz'), path.join(__dirname, 'voz')])
  ipcMain.handle('coach:say', (_e, text, id) => voice.say(text, id))
  ipcMain.on('coach:cancel', () => voice.cancel())
  ipcMain.handle('coach:listen', (_e, wav) => listen(wav))
  ipcMain.handle('coach:screen', (_e, game) => gameWindow(game))
  return { say: voice.say, stop: () => voice.stop() }
}

module.exports = { startCoach }
