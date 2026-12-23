// Los archivos de la app: los pide la ventana (app://petrolapp/…) y también el iPhone por la red local. Un solo sitio decide cuál toca.
const fs = require('node:fs')
const path = require('node:path')
const { promisify } = require('node:util')
const { pathToFileURL } = require('node:url')
const { coverFile } = require('./covers.cjs')
const gunzip = promisify(require('node:zlib').gunzip)

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.wasm': 'application/wasm',
}
const typeOf = (file) => TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream'
const isFile = (file) => { try { return fs.statSync(file).isFile() } catch { return false } }

/** `rel` dentro de `root`, o undefined si intenta salirse. */
function inside(root, rel) {
  const file = path.join(root, rel)
  return file.startsWith(root + path.sep) ? file : undefined
}

/**
 * `dist`: la app web. `art`: carpetas con lo generado en este PC a partir de ETS2, por el principio de su dirección ({ '/juego/': carpeta }).
 * Devuelve la función que busca una ruta de la web: { file, type, gz } (gz: en el disco está comprimido), o undefined si no existe.
 */
function createFinder(dist, art = {}) {
  return (pathname) => {
    let p
    try { p = decodeURIComponent(pathname) } catch { return undefined } // «/%»: dirección mal escrita
    if (p.includes('\0')) return undefined
    const cover = coverFile(p)
    if (cover) return { file: cover, type: typeOf(cover), gz: false }
    const prefix = Object.keys(art).find((k) => p.startsWith(k))
    const candidates = [inside(dist, p === '/' ? 'index.html' : p)]
    if (prefix) candidates.push(p === `${prefix}_3d/index.html` ? path.join(dist, 'truck3d', 'index.html') : inside(art[prefix], p.slice(prefix.length))) // el visor es de RaceLife, no del juego
    for (const file of candidates) {
      if (!file) continue
      if (isFile(file)) return { file, type: typeOf(file), gz: false }
      if (isFile(`${file}.gz`)) return { file: `${file}.gz`, type: typeOf(file), gz: true } // los modelos 3D van comprimidos en la app instalada (pack.mjs)
    }
    return undefined
  }
}

/** Responde a la ventana. `net` es el de Electron: con él los archivos grandes van a trozos. */
async function respond(find, url, net) {
  const { pathname } = new URL(url)
  // El service worker de la versión web no hace falta aquí (los archivos ya son locales): sin esto da un error en cada arranque.
  if (pathname === '/registerSW.js') return new Response('', { headers: { 'content-type': 'text/javascript' } })
  const hit = find(pathname)
  if (!hit) return new Response('No existe', { status: 404 })
  if (hit.gz) return new Response(await gunzip(await fs.promises.readFile(hit.file)), { headers: { 'content-type': hit.type } })
  return net.fetch(pathToFileURL(hit.file).toString())
}

module.exports = { createFinder, respond }
