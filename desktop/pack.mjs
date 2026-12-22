// Empaqueta la app para Windows sin dependencias extra: copia el Electron ya instalado, lo renombra y le pone la app dentro.
// Resultado: ../release/RaceLife/RaceLife.exe
import { execSync } from 'node:child_process'
import { rcedit } from 'rcedit'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const out = '../release/RaceLife'
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
execSync('npm run build', { cwd: '../app', stdio: 'inherit' })
rmSync(out, { recursive: true, force: true })
cpSync('node_modules/electron/dist', out, { recursive: true })
renameSync(`${out}/electron.exe`, `${out}/RaceLife.exe`)
// icono propio en el .exe (el del acceso directo, la barra de tareas y el explorador de archivos)
await rcedit(`${out}/RaceLife.exe`, { icon: 'icon.ico', 'version-string': { ProductName: 'RaceLife', FileDescription: 'RaceLife' } })
rmSync(`${out}/resources/default_app.asar`, { force: true })
mkdirSync(`${out}/resources/app`, { recursive: true })
cpSync('icon.ico', `${out}/resources/icon.ico`)
for (const f of ['main.cjs', 'telemetry.cjs', 'rbr.cjs', 'gt7.cjs', 'lan.cjs', 'images.cjs', 'carphotos.cjs', 'modfolders.cjs', 'cert.cjs', 'cert.ps1', 'listen.ps1', 'preload.cjs', 'shm.ps1', 'iracing.ps1', 'rf2.ps1', 'r3e.ps1', 'ams2.ps1', 'truck.ps1', 'truck-extras.cjs', 'drivers.cjs', 'simsetup.cjs', 'tracks.cjs', 'acr.cjs', 'moza.cjs', 'coach-overlay.cjs', 'coach-voice.cjs', 'models.cjs']) if (existsSync(f)) cpSync(f, `${out}/resources/app/${f}`)
cpSync('ets2art', `${out}/resources/app/ets2art`, { recursive: true })
// extractor de sk-zk (GPL-2.0), programa aparte: con su licencia al lado
if (existsSync('vendor/extractor')) cpSync('vendor/extractor', `${out}/resources/extractor`, { recursive: true })
writeFileSync(`${out}/resources/app/package.json`, JSON.stringify({ name: 'racelife', version, main: 'main.cjs' }))
cpSync('../app/dist', `${out}/resources/app-dist`, { recursive: true })
// para pesar menos: los modelos 3D de los camiones van comprimidos (main.cjs los descomprime al vuelo)
const models = `${out}/resources/app-dist/juego/_3d`
for (const f of existsSync(models) ? readdirSync(models, { recursive: true }) : []) {
  if (!/\.(json|dds)$/.test(f)) continue
  writeFileSync(`${models}/${f}.gz`, gzipSync(readFileSync(`${models}/${f}`), { level: 9 }))
  rmSync(`${models}/${f}`)
}
// y sin los idiomas del navegador que la app no usa
for (const f of readdirSync(`${out}/locales`)) if (!['es.pak', 'es-419.pak', 'en-US.pak'].includes(f)) rmSync(`${out}/locales/${f}`)
if (existsSync('voz')) cpSync('voz', `${out}/resources/voz`, { recursive: true, filter: (f) => !f.endsWith('.zip') && !(f.endsWith('_dict') && !/[\\/](es|en)_dict$/.test(f)) })
console.log('Listo:', `${out}/RaceLife.exe`)
