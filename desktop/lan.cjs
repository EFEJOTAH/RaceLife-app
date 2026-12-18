// Servidor de la red local: el iPhone abre la app desde el PC y sincroniza los datos en los dos sentidos.
//  - https://IP:8765 → la app (la misma carpeta dist que usa la ventana de Windows) y POST /sync, con un certificado propio (ver cert.cjs):
//    con HTTPS el iPhone la instala como app aparte, que abre sin el PC, con GPS y sin conexión.
//  - http://IP:8766 → solo una página con las instrucciones y el certificado (ca.cer) que el iPhone tiene que instalar una vez.
//  - POST /sync → recibe la copia del iPhone (zip), la combina en la app de Windows y devuelve la copia del PC. Pide el código de emparejamiento.
// Si no se puede crear el certificado, la app se sirve sin HTTPS por el 8765 (el iPhone podrá usarla solo con el PC encendido y sin GPS).
const http = require('node:http')
const https = require('node:https')
const os = require('node:os')
const path = require('node:path')
const fs = require('node:fs')
const crypto = require('node:crypto')
const { ensureCert } = require('./cert.cjs')

const PORT = 8765
const SETUP_PORT = 8766
const MAX_BODY = 300 * 1024 * 1024
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.webp': 'image/webp',
}

/** IP del PC en la red local (la de casa suele empezar por 192.168 o 10.). */
function lanIp() {
  const all = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal)
  return (all.find((i) => /^(192\.168|10\.)/.test(i.address)) ?? all[0])?.address
}

/** Código de emparejamiento: se crea una vez y se guarda, para no tener que volver a teclearlo en el iPhone. */
function pairingCode(dir) {
  const file = path.join(dir, 'sync-code.txt')
  try { return fs.readFileSync(file, 'utf8').trim() } catch { /* primera vez */ }
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(file, code)
  return code
}

const sameCode = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))

const setupPage = (ip) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>RaceLife en el iPhone</title>
<body style="font:17px/1.5 -apple-system,sans-serif;background:#0b0b0f;color:#fff;padding:20px;max-width:560px;margin:auto">
<h1>RaceLife en el iPhone</h1>
<p><b>1.</b> Toca aquí para bajar el certificado: <a style="color:#ff4d4d" href="/ca.cer">Descargar certificado</a> y pulsa «Permitir».</p>
<p><b>2.</b> Ve a <b>Ajustes → General → VPN y gestión de dispositivos</b>, toca «PetrolApp Local CA» e <b>Instalar</b>.</p>
<p><b>3.</b> Ve a <b>Ajustes → General → Información → Ajustes de confianza de certificados</b> y activa «PetrolApp Local CA».</p>
<p><b>4.</b> Abre <a style="color:#ff4d4d" href="https://${ip}:${PORT}">https://${ip}:${PORT}</a> en Safari, pulsa Compartir → <b>Añadir a pantalla de inicio</b>.</p>
<p style="color:#aaa">El certificado solo sirve para hablar con tu PC; no se usa en ninguna otra web.</p></body>`

/** `sync(bytes)` recibe la copia del iPhone y devuelve (promesa) la del PC. */
function startLan({ dist, dataDir, sync }) {
  const code = pairingCode(dataDir)
  const state = { secure: false }
  const handle = (req, res) => {
    const { pathname } = new URL(req.url, 'http://x')
    if (req.method === 'POST' && pathname === '/sync') {
      if (!sameCode(String(req.headers['x-petrol-code'] ?? ''), code)) { res.writeHead(401).end('Código incorrecto'); return }
      const chunks = []
      let size = 0
      req.on('data', (c) => {
        size += c.length
        if (size > MAX_BODY) { res.writeHead(413).end(); req.destroy(); return }
        chunks.push(c)
      })
      req.on('end', () => {
        sync(new Uint8Array(Buffer.concat(chunks)))
          .then((out) => res.writeHead(200, { 'content-type': 'application/zip' }).end(Buffer.from(out)))
          .catch(() => res.writeHead(500).end('No se pudo combinar'))
      })
      return
    }
    if (req.method !== 'GET') { res.writeHead(405).end(); return }
    const file = path.normalize(path.join(dist, pathname === '/' ? 'index.html' : decodeURIComponent(pathname)))
    if (!file.startsWith(dist + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404).end(); return }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' })
    fs.createReadStream(file).pipe(res)
  }
  const servers = []
  const listen = (server, port) => {
    server.on('error', () => {}) // puerto ocupado: la sincronización simplemente no está disponible
    server.listen(port, '0.0.0.0')
    servers.push(server)
  }

  const ip = lanIp()
  const host = os.hostname()
  void ensureCert(dataDir, [host, `${host}.local`], ip ? [ip] : []).then((cert) => {
    if (cert) {
      state.secure = true
      listen(https.createServer(cert, handle), PORT)
      // la página de instalación va por http (el iPhone aún no confía en el certificado)
      listen(http.createServer((req, res) => {
        const { pathname } = new URL(req.url, 'http://x')
        if (pathname === '/ca.cer') {
          res.writeHead(200, { 'content-type': 'application/x-x509-ca-cert' }).end(fs.readFileSync(path.join(dataDir, 'ca.cer')))
        } else {
          res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(setupPage(ip))
        }
      }), SETUP_PORT)
    } else {
      listen(http.createServer(handle), PORT)
    }
  })
  return {
    info: () => ({
      url: lanIp() ? `${state.secure ? 'https' : 'http'}://${lanIp()}:${PORT}` : undefined,
      setupUrl: state.secure && lanIp() ? `http://${lanIp()}:${SETUP_PORT}` : undefined,
      secure: state.secure,
      code,
    }),
    stop: () => servers.forEach((s) => s.close()),
  }
}

module.exports = { startLan, lanIp, PORT }
