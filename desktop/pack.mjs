// Empaqueta la app para Windows: copia el Electron ya instalado, lo renombra y le pone la app dentro.
// Resultado: ../release/RaceLife/RaceLife.exe. Con --publico, sin las imágenes sacadas de ETS2 (cada uno genera las suyas).
import { execFileSync, execSync } from 'node:child_process'
import { rcedit } from 'rcedit'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { buildReader } from './build-reader.mjs'

process.chdir(import.meta.dirname)
const out = '../release/RaceLife'
const resources = `${out}/resources`
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))

// una pieza de menos en la parte de Windows deja la ventana en blanco sin ningún aviso: se comprueba antes de empaquetar
execFileSync(process.execPath, ['../app/node_modules/typescript/bin/tsc', '-p', '.'], { stdio: 'inherit' })
buildReader()
execFileSync(process.execPath, ['node_modules/electron/install.js'], { stdio: 'inherit' }) // Electron ya no baja su programa al instalarse: solo si falta
execSync('npm run build', { cwd: '../app', stdio: 'inherit' })

rmSync(out, { recursive: true, force: true })
cpSync('node_modules/electron/dist', out, { recursive: true })
renameSync(`${out}/electron.exe`, `${out}/RaceLife.exe`)
// icono propio en el .exe (el del acceso directo, la barra de tareas y el explorador de archivos)
await rcedit(`${out}/RaceLife.exe`, { icon: 'icon.ico', 'version-string': { ProductName: 'RaceLife', FileDescription: 'RaceLife' } })
rmSync(`${resources}/default_app.asar`, { force: true })
cpSync('icon.ico', `${resources}/icon.ico`)

mkdirSync(`${resources}/app`, { recursive: true })
for (const f of readdirSync('.')) if (/\.(cjs|ps1)$/.test(f)) cpSync(f, `${resources}/app/${f}`)
for (const dir of ['bin', 'ets2art']) cpSync(dir, `${resources}/app/${dir}`, { recursive: true })
writeFileSync(`${resources}/app/package.json`, JSON.stringify({ name: 'racelife', version, main: 'main.cjs' }))
// extractor de sk-zk (GPL-2.0), programa aparte: con su licencia al lado
if (existsSync('vendor/extractor')) cpSync('vendor/extractor', `${resources}/extractor`, { recursive: true })
if (existsSync('voz')) cpSync('voz', `${resources}/voz`, { recursive: true, filter: (f) => !f.endsWith('.zip') && !(f.endsWith('_dict') && !/[\\/](es|en)_dict$/.test(f)) })

const web = `${resources}/app-dist`
cpSync('../app/dist', web, { recursive: true })
if (process.argv.includes('--publico')) rmSync(`${web}/juego`, { recursive: true, force: true })
// para pesar menos: los modelos 3D de los camiones van comprimidos (files.cjs los descomprime al vuelo)
const models = `${web}/juego/_3d`
for (const f of existsSync(models) ? readdirSync(models, { recursive: true }) : []) {
  if (!/\.(json|dds)$/.test(f)) continue
  writeFileSync(`${models}/${f}.gz`, gzipSync(readFileSync(`${models}/${f}`), { level: 9 }))
  rmSync(`${models}/${f}`)
}
// y sin los idiomas del navegador que la app no usa
for (const f of readdirSync(`${out}/locales`)) if (!['es.pak', 'es-419.pak', 'en-US.pak'].includes(f)) rmSync(`${out}/locales/${f}`)
console.log('Listo:', `${out}/RaceLife.exe`)
