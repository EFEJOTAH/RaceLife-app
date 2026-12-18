// Empaqueta la app para Windows sin dependencias extra: copia el Electron ya instalado, lo renombra y le pone la app dentro.
// Resultado: ../release/RaceLife/RaceLife.exe
import { execSync } from 'node:child_process'
import { rcedit } from 'rcedit'
import { cpSync, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'

const out = '../release/RaceLife'
execSync('npm run build', { cwd: '../app', stdio: 'inherit' })
rmSync(out, { recursive: true, force: true })
cpSync('node_modules/electron/dist', out, { recursive: true })
renameSync(`${out}/electron.exe`, `${out}/RaceLife.exe`)
// icono propio en el .exe (el del acceso directo, la barra de tareas y el explorador de archivos)
await rcedit(`${out}/RaceLife.exe`, { icon: 'icon.ico', 'version-string': { ProductName: 'RaceLife', FileDescription: 'RaceLife' } })
rmSync(`${out}/resources/default_app.asar`, { force: true })
mkdirSync(`${out}/resources/app`, { recursive: true })
cpSync('icon.ico', `${out}/resources/icon.ico`)
for (const f of ['main.cjs', 'telemetry.cjs', 'rbr.cjs', 'gt7.cjs', 'lan.cjs', 'images.cjs', 'carphotos.cjs', 'modfolders.cjs', 'cert.cjs', 'cert.ps1', 'listen.ps1', 'preload.cjs', 'shm.ps1', 'iracing.ps1', 'rf2.ps1', 'r3e.ps1', 'truck.ps1', 'truck-extras.cjs', 'drivers.cjs', 'simsetup.cjs', 'tracks.cjs', 'acr.cjs', 'moza.cjs', 'coach-overlay.cjs', 'coach-voice.cjs']) if (existsSync(f)) cpSync(f, `${out}/resources/app/${f}`)
writeFileSync(`${out}/resources/app/package.json`, JSON.stringify({ name: 'racelife', version: '0.1.0', main: 'main.cjs' }))
cpSync('../app/dist', `${out}/resources/app-dist`, { recursive: true })
if (existsSync('voz')) cpSync('voz', `${out}/resources/voz`, { recursive: true, filter: (f) => !f.endsWith('.zip') })
console.log('Listo:', `${out}/RaceLife.exe`)
