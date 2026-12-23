// Voz del coach, neuronal y sin internet: diez voces de Supertonic y, de reserva, Piper. Cada motor se queda abierto, para no cargar la voz en cada frase.
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const MODEL = 'es_ES-davefx-medium.onnx'
const TIMEOUT_MS = 8000

function engine(exe, args, cwd, line) {
  let proc
  let n = 0
  const stop = () => {
    proc?.kill()
    proc = undefined
  }
  const synth = (text, voice) => new Promise((resolve) => {
    if (!proc) {
      proc = spawn(exe, args, { cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })
      proc.on('error', () => { proc = undefined })
      proc.on('exit', () => { proc = undefined })
      proc.stdin.on('error', () => undefined)
    }
    const p = proc
    const file = path.join(os.tmpdir(), `racelife-voz-${process.pid}-${++n}.wav`)
    const done = (ok) => {
      clearTimeout(timer)
      p.stdout.off('data', onData)
      p.off('exit', onExit)
      p.off('error', onExit)
      let bytes = null
      try {
        if (ok) bytes = fs.readFileSync(file)
      } catch {
        // sin audio: se prueba con la voz de reserva
      }
      fs.rm(file, { force: true }, () => undefined)
      resolve(bytes)
    }
    let out = ''
    const onData = (d) => { // una línea por frase terminada: Piper escribe la ruta, Supertonic ok o err
      out += d
      if (out.includes('\n')) done(!out.startsWith('err'))
    }
    const onExit = () => done(false)
    const timer = setTimeout(() => { stop(); done(false) }, TIMEOUT_MS)
    p.stdout.on('data', onData)
    p.once('exit', onExit)
    p.once('error', onExit)
    p.stdin.write(line(text, file, voice) + '\n')
  })
  return { synth, stop }
}

function createVoice(dirs) {
  const find = (...parts) => dirs.find((d) => fs.existsSync(path.join(d, ...parts)))
  const sDir = find('supertonic', 'racelife-voz.exe')
  const pDir = dirs.find((d) => fs.existsSync(path.join(d, 'piper', 'piper.exe')) && fs.existsSync(path.join(d, MODEL)))
  const natural = sDir && engine(path.join(sDir, 'supertonic', 'racelife-voz.exe'), [], path.join(sDir, 'supertonic'),
    (text, file, voice) => `${voice}\t${file}\t${text.replace(/\s+/g, ' ')}`)
  const piper = pDir && engine(path.join(pDir, 'piper', 'piper.exe'), ['--model', path.join(pDir, MODEL), '--json-input', '--sentence_silence', '0.22', '--length_scale', '0.94', '--noise_scale', '0.75', '--noise_w', '0.95'], undefined,
    (text, file) => JSON.stringify({ text, output_file: file }))
  let queue = Promise.resolve()
  let epoch = 0 // sube al cancelar: lo que esperaba turno se descarta sin sintetizar
  const cache = new Map() // las mismas frases se repiten mucho («Trompo.»): la segunda vez suenan al instante
  return {
    /** voice: 0 a 9 son las voces de Supertonic; -1, la clásica (Piper) */
    say(text, voice = 7) {
      const t = String(text).slice(0, 300)
      const id = Number.isInteger(voice) && voice >= -1 && voice <= 9 ? voice : 7
      const key = `${id}\t${t}`
      const hit = cache.get(key)
      if (hit) {
        cache.delete(key)
        cache.set(key, hit)
        return Promise.resolve(hit)
      }
      const mine = epoch
      return (queue = queue.then(async () => {
        if (mine !== epoch) return null
        const wav = (natural && id >= 0 && (await natural.synth(t, id))) || (piper ? await piper.synth(t) : null)
        if (wav) {
          cache.set(key, wav)
          if (cache.size > 80) cache.delete(cache.keys().next().value)
        }
        return wav
      }))
    },
    /** Descarta las frases que aún esperaban turno (la que ya se está sintetizando termina). */
    cancel() {
      epoch++
    },
    stop() {
      natural?.stop()
      piper?.stop()
    },
  }
}

module.exports = { createVoice }

if (require.main === module) {
  const v = createVoice([path.join(__dirname, 'voz')])
  ;(async () => {
    const first = await v.say('Trompo.', 7)
    const t1 = Date.now()
    if (!first || (await v.say('Trompo.', 7)) !== first || Date.now() - t1 > 5) throw new Error('la memoria de frases no funciona')
    const stale = v.say('Esta frase se cancela antes de sintetizarse.', 7)
    v.cancel()
    if ((await stale) !== null) throw new Error('cancelar no descarta lo pendiente')
    for (const [t, id] of /** @type {[string, number][]} */ ([['Curva siete, frena en ciento veinte.', 7], ['Has frenado trece metros antes. Aguanta más.', 3], ['Esta es la voz clásica.', -1]])) {
      const t0 = Date.now()
      const b = await v.say(t, id)
      if (!b || b.subarray(0, 4).toString() !== 'RIFF') throw new Error('sin audio: ' + t)
      console.log(`${Date.now() - t0} ms, ${b.length} bytes, voz ${id}: ${t}`)
    }
    v.stop()
  })()
}
