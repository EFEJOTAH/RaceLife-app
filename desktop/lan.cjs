// Servidor de la red local: el iPhone abre la app desde el PC y sincroniza los datos en los dos sentidos.
//  - https://IP:8765 → la app (los mismos archivos que la ventana de Windows) y POST /sync, con un certificado propio (ver cert.cjs):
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
const TRIES = 10 // códigos malos seguidos antes de parar un minuto: probar el millón de combinaciones llevaría meses
const LOCK_MS = 60_000

/** IP del PC en la red local (la de casa suele empezar por 192.168 o 10.). */
function lanIp() {
  const all = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal)
  return (all.find((i) => /^(192\.168|10\.)/.test(i.address)) ?? all[0])?.address
}

/** Código de emparejamiento: se crea una vez y se guarda, para no tener que volver a teclearlo en el iPhone. */
function pairingCode(dir) {
  const file = path.join(dir, 'sync-code.txt')
  try {
    const saved = fs.readFileSync(file, 'utf8').trim()
    if (/^\d{6}$/.test(saved)) return saved
  } catch { /* primera vez */ }
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(file, code)
  return code
}

/** Comprueba el código: 'ok', 'bad' o 'locked' (demasiados fallos seguidos). */
function createGuard(code, now = Date.now) {
  const right = Buffer.from(code)
  let bad = 0, until = 0
  return (given) => {
    if (now() < until) return 'locked'
    const b = Buffer.from(given)
    if (b.length === right.length && crypto.timingSafeEqual(b, right)) { bad = 0; return 'ok' }
    if (++bad >= TRIES) { bad = 0; until = now() + LOCK_MS }
    return 'bad'
  }
}

const setupPage = (ip) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>RaceLife en el iPhone</title>
<body style="font:17px/1.5 -apple-system,sans-serif;background:#0b0b0f;color:#fff;padding:20px;max-width:560px;margin:auto">
<h1>RaceLife en el iPhone</h1>
<p><b>1.</b> Toca aquí para bajar el certificado: <a style="color:#ff4d4d" href="/ca.cer">Descargar certificado</a> y pulsa «Permitir».</p>
<p><b>2.</b> Ve a <b>Ajustes → General → VPN y gestión de dispositivos</b>, toca «PetrolApp Local CA» e <b>Instalar</b>.</p>
<p><b>3.</b> Ve a <b>Ajustes → General → Información → Ajustes de confianza de certificados</b> y activa «PetrolApp Local CA».</p>
<p><b>4.</b> Abre <a style="color:#ff4d4d" href="https://${ip}:${PORT}">https://${ip}:${PORT}</a> en Safari, pulsa Compartir → <b>Añadir a pantalla de inicio</b>.</p>
<p style="color:#aaa">El certificado solo sirve para hablar con tu PC; no se usa en ninguna otra web.</p></body>`

const send = (res, status, body, type = 'text/plain; charset=utf-8') => { res.writeHead(status, { 'content-type': type }).end(body) }

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (c) => {
      size += c.length
      if (size > MAX_BODY) reject(new Error('grande'))
      else chunks.push(c)
    })
    req.on('end', () => resolve(new Uint8Array(Buffer.concat(chunks))))
    req.on('error', reject)
    req.on('close', () => reject(new Error('cortado'))) // tras el final ya no hace nada
  })
}

/** Lo que contesta el servidor. `find` busca los archivos de la app (files.cjs); `sync(bytes)` combina la copia del iPhone y devuelve la del PC. */
function createHandler({ find, check, sync }) {
  return async (req, res) => {
    let pathname
    try { ({ pathname } = new URL(req.url, 'http://x')) } catch { return send(res, 400, 'Dirección no válida') }
    if (req.method === 'POST' && pathname === '/sync') {
      const answer = check(String(req.headers['x-petrol-code'] ?? ''))
      if (answer !== 'ok') return answer === 'locked' ? send(res, 429, 'Demasiados intentos. Espera un minuto.') : send(res, 401, 'Código incorrecto')
      let body
      try { body = await readBody(req) } catch { send(res, 413, 'Copia demasiado grande'); req.destroy(); return }
      try { send(res, 200, Buffer.from(await sync(body)), 'application/zip') } catch { send(res, 500, 'No se pudo combinar') }
      return
    }
    if (req.method !== 'GET') return send(res, 405, '')
    const hit = find(pathname)
    if (!hit) return send(res, 404, '')
    res.writeHead(200, { 'content-type': hit.type, 'cache-control': 'no-cache', ...(hit.gz && { 'content-encoding': 'gzip' }) })
    fs.createReadStream(hit.file).on('error', () => res.destroy()).pipe(res)
  }
}

function startLan({ find, dataDir, sync }) {
  const code = pairingCode(dataDir)
  const handler = createHandler({ find, sync, check: createGuard(code) })
  const servers = []
  let secure = false, stopped = false
  const listen = (server, port) => {
    server.on('error', () => {}) // puerto ocupado: la sincronización simplemente no está disponible
    server.listen(port, '0.0.0.0')
    servers.push(server)
  }

  const ip = lanIp()
  const host = os.hostname()
  void ensureCert(dataDir, [host, `${host}.local`], ip ? [ip] : []).then((cert) => {
    if (stopped) return
    if (!cert) return listen(http.createServer(handler), PORT)
    secure = true
    listen(https.createServer(cert, handler), PORT)
    // la página de instalación va por http (el iPhone aún no confía en el certificado)
    listen(http.createServer((req, res) => {
      if (req.url === '/ca.cer') fs.readFile(path.join(dataDir, 'ca.cer'), (err, cer) => (err ? send(res, 404, '') : send(res, 200, cer, 'application/x-x509-ca-cert')))
      else send(res, 200, setupPage(ip), 'text/html; charset=utf-8')
    }), SETUP_PORT)
  })
  return {
    info() {
      const now = lanIp()
      return { url: now && `${secure ? 'https' : 'http'}://${now}:${PORT}`, setupUrl: secure && now ? `http://${now}:${SETUP_PORT}` : undefined, secure, code }
    },
    stop() { stopped = true; servers.forEach((s) => { s.close(); s.closeAllConnections() }) },
  }
}

module.exports = { startLan, createHandler, createGuard }
