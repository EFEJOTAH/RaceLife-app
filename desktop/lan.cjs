// Servidor de la red local: el iPhone abre la app desde el PC y sincroniza los datos en los dos sentidos.
//  - https://IP:8765 → la app (los mismos archivos que la ventana de Windows) y POST /sync, con un certificado propio (ver cert.cjs):
//    con HTTPS el iPhone la instala como app aparte, que abre sin el PC, con GPS y sin conexión.
//  - http://IP:8766 → solo una página con las instrucciones y el certificado (ca.cer) que el iPhone tiene que instalar una vez.
//  - GET /live → la sesión que se está corriendo, para verla en el iPhone junto al volante. Pide el mismo código.
//  - POST /say → una frase con la voz del ingeniero, para que suene en el iPhone. Pide el mismo código.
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

/** Nombre del certificado tal como sale en los Ajustes del iPhone. */
function certName(file) {
  try { return /CN=(.+)/.exec(new crypto.X509Certificate(fs.readFileSync(file)).subject)?.[1] ?? 'RaceLife' } catch { return 'RaceLife' }
}

/**
 * La página que guía la instalación. Prueba sola si el iPhone ya confía en el certificado y entonces enciende el botón. Abre la app por el nombre del PC
 * si la red lo encuentra (sigue valiendo aunque el router le cambie la IP) y, si no, por la IP. No enseña nunca el código de emparejamiento.
 */
const setupPage = (ip, host, cert) => {
  const urls = [...(/^[a-z0-9-]+$/i.test(host) ? [`https://${host.toLowerCase()}.local:${PORT}`] : []), `https://${ip}:${PORT}`]
  const name = cert.replace(/[<>&"]/g, '')
  return `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#0a0b0d"><meta name="color-scheme" content="dark">
<title>RaceLife en tu iPhone</title>
<style>
*{box-sizing:border-box;margin:0}
body{max-width:560px;margin:auto;padding:max(28px,env(safe-area-inset-top)) 20px calc(40px + env(safe-area-inset-bottom));background:#0a0b0d;color:#f4f2ea;font:17px/1.45 -apple-system,system-ui,sans-serif;-webkit-text-size-adjust:100%;-webkit-tap-highlight-color:transparent}
header{display:flex;align-items:center;gap:16px;margin-bottom:26px}
img{width:72px;height:72px;border-radius:16px}
h1{font-size:28px;line-height:1.1;letter-spacing:-.02em;text-wrap:balance}
ol{list-style:none;padding:0;counter-reset:n}
li{position:relative;padding:0 0 26px 48px;counter-increment:n}
li::before{content:counter(n);position:absolute;left:0;top:-3px;width:32px;height:32px;border-radius:50%;background:#26272b;font-weight:700;line-height:32px;text-align:center}
li:not(:last-child)::after{content:"";position:absolute;left:15px;top:35px;bottom:9px;width:2px;background:#26272b}
h2{font-size:19px;line-height:1.3;margin-bottom:4px}
p{color:#c3c1b9}p+p{margin-top:8px}b{color:#f4f2ea}
.go{display:block;margin-top:12px;padding:15px 18px;border-radius:14px;background:#c6f22e;color:#0a0b0d;font-weight:700;text-align:center;text-decoration:none;touch-action:manipulation;-webkit-user-select:none;user-select:none;transition:transform .12s ease-out}
.go:active{transform:scale(.97)}
.go:not([href]){background:#26272b;color:#a5a39b}
.small{margin-top:10px;font-size:15px}.small a{color:#c6f22e}
.ready li:nth-child(-n+3)::before{content:"\\2713";background:#c6f22e;color:#0a0b0d}
.ready .wait{display:none}
</style>
<header><img src="/icon-192.png" alt=""><h1>RaceLife en tu iPhone</h1></header>
<ol>
<li><h2>Baja el certificado</h2><p>Safari te preguntará: pulsa <b>Permitir</b>. Con él tu iPhone reconoce a tu PC.</p><a class="go" href="/ca.cer">Bajar el certificado</a></li>
<li><h2>Instálalo</h2><p>Abre <b>Ajustes</b> y toca <b>Perfil descargado</b>, arriba del todo. Después, <b>Instalar</b>.</p><p>Si no sale, está en General, VPN y gestión de dispositivos.</p></li>
<li><h2>Dale confianza</h2><p>En <b>Ajustes</b>, entra en <b>General</b>, <b>Información</b>, <b>Ajustes de confianza de certificados</b> y enciende <b>${name}</b>.</p></li>
<li><h2>Abre RaceLife</h2><p id="state" role="status">Cuando enciendas el certificado, este botón se activa solo.</p><a class="go" id="open">Abrir RaceLife</a><p class="small wait">¿No se activa? <a href="${urls.at(-1)}">Ábrela de todas formas</a></p></li>
<li><h2>Ponla en tu pantalla de inicio</h2><p>En Safari pulsa <b>Compartir</b> y <b>Añadir a pantalla de inicio</b>. Si no ves Compartir, está dentro de los tres puntos.</p><p>Ábrela desde su icono una vez con el PC encendido: se guarda entera y desde entonces funciona sin conexión.</p></li>
</ol>
<p class="small">El certificado solo sirve para hablar con este PC. Para quitarlo: Ajustes, General, VPN y gestión de dispositivos.</p>
<script>
const urls=${JSON.stringify(urls)}
async function look(){
  for(const url of urls){
    const stop=new AbortController(),t=setTimeout(()=>stop.abort(),2500)
    try{
      await fetch(url+'/icon-192.png',{mode:'no-cors',cache:'no-store',signal:stop.signal})
      document.getElementById('open').href=url
      document.getElementById('state').textContent='Todo listo: tu iPhone ya confía en tu PC.'
      document.body.classList.add('ready')
      return
    }catch{}finally{clearTimeout(t)}
  }
  setTimeout(look,1500)
}
look()
</script></html>`
}

/** El servidor de la instalación, por http porque el iPhone aún no confía en nosotros: la página, el certificado y el icono. Nada más. */
const createSetupHandler = ({ find, dataDir, ip, host }) => (req, res) => {
  const cer = path.join(dataDir, 'ca.cer')
  if (req.url === '/ca.cer') return fs.readFile(cer, (err, bytes) => (err ? send(res, 404, '') : send(res, 200, bytes, 'application/x-x509-ca-cert')))
  const icon = req.url === '/icon-192.png' && find(req.url)
  if (icon) return fs.readFile(icon.file, (err, bytes) => (err ? send(res, 404, '') : send(res, 200, bytes, 'image/png')))
  send(res, 200, setupPage(ip, host, certName(cer)), 'text/html; charset=utf-8')
}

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

/** Lo que contesta el servidor. `find` busca los archivos de la app (files.cjs); `sync(bytes)` combina la copia del iPhone y devuelve la del PC; `live()` da la sesión en directo; `say(texto, voz)`, un WAV. */
function createHandler({ find, check, sync, live, say }) {
  return async (req, res) => {
    let pathname
    try { ({ pathname } = new URL(req.url, 'http://x')) } catch { return send(res, 400, 'Dirección no válida') }
    const watching = req.method === 'GET' && pathname === '/live'
    if (watching || (req.method === 'POST' && (pathname === '/sync' || pathname === '/say'))) {
      const answer = check(String(req.headers['x-petrol-code'] ?? ''))
      if (answer !== 'ok') return answer === 'locked' ? send(res, 429, 'Demasiados intentos. Espera un minuto.') : send(res, 401, 'Código incorrecto')
      if (watching) {
        try { send(res, 200, Buffer.from(await live()), 'application/json') } catch { send(res, 503, 'La app no contesta') }
        return
      }
      let body
      try { body = await readBody(req) } catch { send(res, 413, 'Copia demasiado grande'); req.destroy(); return }
      if (pathname === '/say') {
        let ask
        try { ask = JSON.parse(Buffer.from(body).toString('utf8')) } catch { return send(res, 400, 'Petición no válida') }
        const wav = await say(String(ask?.text ?? ''), Number(ask?.voice)).catch(() => null)
        return wav ? send(res, 200, wav, 'audio/wav') : send(res, 503, 'Sin voz')
      }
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

function startLan({ find, dataDir, sync, live, say }) {
  const code = pairingCode(dataDir)
  const handler = createHandler({ find, sync, live, say, check: createGuard(code) })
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
    listen(http.createServer(createSetupHandler({ find, dataDir, ip, host })), SETUP_PORT)
  })
  return {
    info() {
      const now = lanIp()
      return { url: now && `${secure ? 'https' : 'http'}://${now}:${PORT}`, setupUrl: secure && now ? `http://${now}:${SETUP_PORT}` : undefined, secure, code }
    },
    stop() { stopped = true; servers.forEach((s) => { s.close(); s.closeAllConnections() }) },
  }
}

module.exports = { startLan, createHandler, createSetupHandler, createGuard }
