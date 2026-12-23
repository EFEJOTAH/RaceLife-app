// Grabar vídeo: el lienzo con los datos encima y las cámaras del móvil.
import { drawHud, type Hud } from './draw'

const videoType = () => ['video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t))
export const videoName = (type: string) => `vuelta-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${type.includes('mp4') ? 'mp4' : 'webm'}`

/** Empieza a grabar un lienzo con su sonido; la función que devuelve para y entrega el vídeo. */
export function record(canvas: HTMLCanvasElement, audio: MediaStreamTrack[]) {
  const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...audio])
  const type = videoType()
  const rec = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 8_000_000 } : undefined)
  const chunks: Blob[] = []
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
  rec.start(1000)
  return () =>
    new Promise<Blob>((done) => {
      rec.onstop = () => done(new Blob(chunks, { type: rec.mimeType }))
      rec.stop()
    })
}

async function openCamera(facingMode: 'environment' | 'user', width: number, audio: boolean) {
  const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode, width: { ideal: width } }, audio })
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.srcObject = media
  await video.play()
  return { media, video }
}
const stopAll = (m: MediaStream) => m.getTracks().forEach((t) => t.stop())

/**
 * Graba con la cámara trasera y los datos encima mientras ruedas; con `both`, además tu cara en una esquina con la delantera.
 * Muchos móviles (el iPhone entre ellos) no dejan usar las dos a la vez: entonces se queda solo la trasera y `dual` vale false.
 * `stop()` entrega el vídeo.
 */
export async function startCamera(hud: () => Hud, both = false) {
  let back = await openCamera('environment', 1280, true)
  let face: Awaited<ReturnType<typeof openCamera>> | undefined
  if (both) {
    face = await openCamera('user', 640, false).catch(() => undefined)
    // si abrir la delantera ha apagado la trasera, se renuncia a la cara y se vuelve a abrir la trasera
    await new Promise((r) => setTimeout(r, 400))
    const main = back.media.getVideoTracks()[0]
    if (face && (main.muted || main.readyState === 'ended')) {
      stopAll(face.media)
      face = undefined
      stopAll(back.media)
      back = await openCamera('environment', 1280, true)
    }
  }
  const { media, video } = back
  const canvas = document.createElement('canvas')
  canvas.width = video.videoWidth || 1280
  canvas.height = video.videoHeight || 720
  const ctx = canvas.getContext('2d')!
  let raf = 0
  const draw = () => {
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    const f = face?.video
    if (f?.videoWidth) {
      // tu cara arriba a la derecha, como espejo y con marco
      const w = Math.round(canvas.width * 0.24)
      const h = Math.round((w * f.videoHeight) / f.videoWidth)
      const x = canvas.width - w - Math.round(canvas.width * 0.025)
      const y = Math.round(canvas.width * 0.025)
      ctx.save()
      ctx.translate(x + w, y)
      ctx.scale(-1, 1)
      ctx.drawImage(f, 0, 0, w, h)
      ctx.restore()
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'
      ctx.lineWidth = Math.max(2, canvas.width / 400)
      ctx.strokeRect(x, y, w, h)
    }
    drawHud(ctx, canvas.width, canvas.height, hud())
    raf = requestAnimationFrame(draw)
  }
  draw()
  const stopRecording = record(canvas, media.getAudioTracks())
  const release = () => {
    cancelAnimationFrame(raf)
    stopAll(media)
    if (face) stopAll(face.media)
  }
  return {
    dual: !!face,
    release,
    async stop() {
      const blob = await stopRecording()
      release()
      return blob
    },
  }
}
