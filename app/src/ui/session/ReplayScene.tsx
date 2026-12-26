import { useEffect, useRef } from 'preact/hooks'
import { tilesAlong, tilesFor, type Georef } from '../../analysis/georef'
import { pedalAt } from '../../analysis/pedalMarks'
import type { LapProfile } from '../../analysis/profile'
import { momentAt } from '../../analysis/replay'
import { watchTilt } from '../../lib/tilt'
import { replayCar } from './replayCar'
import { PEDAL_COLOR } from './replayParts'
import { onTiles, photo, preload } from './satTiles'

export const CAMS = { chase: 'Persecución', far: 'Persecución lejana', cockpit: 'Cabina', top: 'Aérea' }
export type Cam = keyof typeof CAMS

function mainColor(): string {
  return getComputedStyle(document.documentElement).getPropertyValue('--lime').trim() || '#c6f22e'
}

/** El suelo del 3D: todo el circuito con poco detalle y, a lo largo de la pista, con bastante. El fino se pone alrededor del coche. */
function satelliteTiles(g: Georef, p: LapProfile) {
  const pad = 350
  return {
    far: tilesFor(g, Math.min(...p.x) - pad, Math.max(...p.x) + pad, Math.min(...p.z) - pad, Math.max(...p.z) + pad, 40),
    near: tilesAlong(g, p.x, p.z, 110, 9, 17),
  }
}

/** La vuelta en 3D: pista (o satélite), el coche, el fantasma de la referencia y cuatro cámaras. */
export function ReplayScene({ lap, refLap, geo, state, onError }: { lap: LapProfile; refLap?: LapProfile; geo?: Georef; state: { current: { ms: number; cam: Cam } }; onError: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let stop = () => {}, gone = false
    Promise.all([import('three'), import('three/addons/environments/RoomEnvironment.js')]).then(([T, { RoomEnvironment }]) => {
      const el = box.current
      if (gone || !el) return
      const renderer = new T.WebGLRenderer({ antialias: true })
      renderer.setPixelRatio(Math.min(2, devicePixelRatio))
      el.appendChild(renderer.domElement)
      const scene = new T.Scene()
      let arrived = 0 // sube con cada foto que llega y cada cambio de tamaño: hay algo nuevo que pintar
      const offTiles = onTiles(() => { arrived++ })
      // cielo de atardecer que acompaña a la cámara; la niebla usa el color del horizonte y el suelo se funde con él
      const HORIZON = '#9fb4c9'
      scene.background = new T.Color(HORIZON)
      scene.fog = new T.Fog(HORIZON, 250, 1500)
      const dome = new T.SphereGeometry(4000, 32, 16)
      const zenith = new T.Color('#1d3f6e'), low = new T.Color(HORIZON), mix = new T.Color()
      const sky: number[] = []
      for (let i = 0; i < dome.attributes.position.count; i++) {
        mix.copy(low).lerp(zenith, Math.min(1, Math.max(0, dome.attributes.position.getY(i) / 1800)))
        sky.push(mix.r, mix.g, mix.b)
      }
      dome.setAttribute('color', new T.Float32BufferAttribute(sky, 3))
      const heaven = new T.Mesh(dome, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false }))
      scene.add(heaven)
      const camera = new T.PerspectiveCamera(55, 1, 0.5, 6000)
      scene.add(new T.HemisphereLight('#dfe6f0', '#14161a', 2.2))
      const sun = new T.DirectionalLight('#ffffff', 1.6)
      sun.position.set(200, 400, 100)
      scene.add(sun)
      // un plató para que la pintura y las llantas del coche tengan algo que reflejar
      const pmrem = new T.PMREMGenerator(renderer)
      const room = new RoomEnvironment()
      const studio = pmrem.fromScene(room, 0.04)
      room.dispose()
      pmrem.dispose()
      scene.environment = studio.texture
      scene.environmentIntensity = 0.25

      // una cinta a lo largo de la trazada: sirve para el asfalto y para las líneas pintadas
      const ribbon = (p: LapProfile, from: number, to: number, y: number, color: string | ((i: number) => string)) => {
        const pos: number[] = [], idx: number[] = [], col: number[] = [], c = new T.Color()
        const last = p.x.length - 1
        for (let i = 0; i <= last; i++) {
          const a = Math.max(0, i - 1), b = Math.min(last, i + 1)
          const dx = p.x[b] - p.x[a], dz = p.z[b] - p.z[a], n = Math.hypot(dx, dz) || 1
          c.set(typeof color === 'string' ? color : color(i))
          for (const o of [from, to]) {
            pos.push(p.x[i] - (dz / n) * o, y, p.z[i] + (dx / n) * o)
            col.push(c.r, c.g, c.b)
          }
          if (i < last) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2)
        }
        const g = new T.BufferGeometry()
        g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
        g.setAttribute('color', new T.Float32BufferAttribute(col, 3))
        g.setIndex(idx)
        g.computeVertexNormals()
        scene.add(new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })))
      }
      const flat = () => {
        const grass = new T.Mesh(new T.CircleGeometry(3900, 48).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#3d4a33' }))
        grass.position.set(lap.x[0], -0.15, lap.z[0])
        scene.add(grass)
        ribbon(lap, -7, 7, 0, '#272b33')
        ribbon(lap, -7, -6.7, 0.02, '#aab0bb')
        ribbon(lap, 6.7, 7, 0.02, '#aab0bb')
      }
      if (geo) {
        const loader = new T.TextureLoader()
        loader.setCrossOrigin('anonymous')
        const sat = satelliteTiles(geo, lap)
        const all = [...sat.far.map((t) => ({ t, y: -0.6 })), ...sat.near.map((t) => ({ t, y: -0.05 }))]
        let ok = 0, bad = 0, drawn = false
        // si ninguna foto llega (sin internet, mapa bloqueado) la pista se dibuja plana en vez de dejar todo negro
        const settle = () => { if (!drawn && !gone && ok === 0 && bad >= all.length) { drawn = true; flat(); arrived++ } }
        if (all.length === 0) flat()
        for (const { t, y } of all) {
          // hasta que llega su foto no se pinta: se ve la capa de debajo
          const mat = new T.MeshBasicMaterial({ color: '#2a2f38', visible: y < -0.5 })
          loader.load(t.url, (tex) => {
            ok++
            arrived++
            tex.colorSpace = T.SRGBColorSpace
            tex.anisotropy = renderer.capabilities.getMaxAnisotropy()
            mat.visible = true
            mat.map = tex
            mat.color.set('#ffffff')
            mat.needsUpdate = true
          }, undefined, () => { bad++; settle() })
          const ground = new T.Mesh(new T.PlaneGeometry(t.w, t.h), mat)
          ground.rotation.x = -Math.PI / 2
          ground.position.set(t.x + t.w / 2, y, t.z + t.h / 2)
          scene.add(ground)
        }
      } else {
        flat()
      }
      // el detalle fino se va poniendo alrededor del coche y se quita lo que queda atrás: cargar la pista entera pesaba demasiado
      const sharp = new Map<string, InstanceType<typeof T.Mesh>>()
      const around = (x: number, z: number, r: number) => (geo ? tilesFor(geo, x - r, x + r, z - r, z + r, 30, 19) : [])
      const sharpen = (ms: number) => {
        const at = momentAt(lap, ms), fx = Math.sin(at.heading), fz = Math.cos(at.heading)
        const wanted: string[] = []
        for (const t of [...around(at.x + fx * 40, at.z + fz * 40, 80), ...around(at.x + fx * 180, at.z + fz * 180, 70)]) {
          if (sharp.has(t.url)) continue
          const img = photo(t.url)
          if (!img) { wanted.push(t.url); continue }
          const tex = new T.Texture(img)
          tex.colorSpace = T.SRGBColorSpace
          tex.anisotropy = renderer.capabilities.getMaxAnisotropy()
          tex.needsUpdate = true
          const ground = new T.Mesh(new T.PlaneGeometry(t.w, t.h), new T.MeshBasicMaterial({ map: tex }))
          ground.rotation.x = -Math.PI / 2
          ground.position.set(t.x + t.w / 2, -0.03, t.z + t.h / 2)
          scene.add(ground)
          sharp.set(t.url, ground)
        }
        for (const later of [3000, 6000, 10000]) {
          const next = momentAt(lap, ms + later)
          wanted.push(...around(next.x, next.z, 80).map((t) => t.url))
        }
        preload(wanted, true)
        while (sharp.size > 110) {
          const [url, old] = sharp.entries().next().value!
          const mat = old.material as InstanceType<typeof T.MeshBasicMaterial>
          sharp.delete(url)
          scene.remove(old)
          old.geometry.dispose()
          mat.map?.dispose()
          mat.dispose()
        }
      }
      let tick = 0, lastMs = -1
      const paused = (ms: number) => { const same = ms === lastMs; lastMs = ms; return same }

      if (refLap) ribbon(refLap, -0.15, 0.15, 0.03, '#ffffff')
      ribbon(lap, -0.35, 0.35, 0.04, (i) => PEDAL_COLOR[pedalAt(lap, i)])

      const car = (color: string, opacity: number) => {
        const g = replayCar(T, color, opacity)
        scene.add(g)
        return g
      }
      const me = car(mainColor(), 1)
      const ghost = refLap ? car('#ffffff', 0.35) : undefined

      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
      lap.x.forEach((x, k) => { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, lap.z[k]); maxZ = Math.max(maxZ, lap.z[k]) })
      const size = Math.max(maxX - minX, maxZ - minZ)

      const resize = () => {
        const w = el.clientWidth || 1, h = el.clientHeight || 1
        renderer.setSize(w, h, false)
        camera.aspect = w / h
        camera.updateProjectionMatrix()
        arrived++
      }
      resize()
      const watch = new ResizeObserver(resize)
      watch.observe(el)

      // al inclinar el móvil se mira alrededor, como girando la cabeza
      let look = { x: 0, y: 0 }
      const gaze = { x: 0, y: 0 }
      const offTilt = watchTilt((t) => { look = t })

      let frame = 0, heading: number | undefined
      let shown = '' // lo último que se pintó: en pausa y sin nada nuevo no se vuelve a pintar
      const draw = () => {
        frame = requestAnimationFrame(draw)
        const { ms, cam } = state.current
        const at = momentAt(lap, ms)
        const now = `${ms} ${cam} ${arrived}`
        const turning = heading !== undefined && cam !== 'top' && Math.abs(Math.sin((at.heading - heading) / 2)) > 0.0005
        const looking = cam !== 'top' && Math.abs(look.x - gaze.x) + Math.abs(look.y - gaze.y) > 0.01
        if (now === shown && !turning && !looking) return
        gaze.x += (look.x - gaze.x) * 0.15
        gaze.y += (look.y - gaze.y) * 0.15
        shown = now
        me.position.set(at.x, 0, at.z)
        if (cam !== 'top' && (paused(ms) || tick++ % 6 === 0)) sharpen(ms)
        me.rotation.y = at.heading
        if (ghost && refLap) {
          const r = momentAt(refLap, ms)
          ghost.position.set(r.x, 0, r.z)
          ghost.rotation.y = r.heading
        }
        // la cámara sigue el giro con algo de retraso, por el camino corto
        heading = heading === undefined ? at.heading : heading + Math.atan2(Math.sin(at.heading - heading), Math.cos(at.heading - heading)) * 0.12
        const side = heading - gaze.x * 0.7
        const fx = Math.sin(side), fz = Math.cos(side)
        scene.fog = cam === 'top' ? null : scene.fog ?? new T.Fog(HORIZON, 250, 1500)
        if (cam === 'top') {
          camera.position.set((minX + maxX) / 2, size * 1.1 + 50, (minZ + maxZ) / 2 + 1)
          camera.lookAt((minX + maxX) / 2, 0, (minZ + maxZ) / 2)
          me.scale.setScalar(Math.max(1, size / 120))
          ghost?.scale.setScalar(Math.max(1, size / 120))
        } else {
          me.scale.setScalar(1)
          ghost?.scale.setScalar(1)
          const [back, up, ahead] = cam === 'cockpit' ? [-0.2, 1.35, 30] : cam === 'chase' ? [8, 3, 10] : [17, 6.5, 16]
          camera.position.set(at.x - fx * back, up, at.z - fz * back)
          camera.lookAt(at.x + fx * ahead, 1 - gaze.y * ahead * 0.25, at.z + fz * ahead)
        }
        me.visible = cam !== 'cockpit'
        heaven.position.copy(camera.position)
        renderer.render(scene, camera)
      }
      draw()
      stop = () => {
        cancelAnimationFrame(frame)
        offTilt()
        offTiles()
        watch.disconnect()
        scene.traverse((o) => {
          const mesh = o as InstanceType<typeof T.Mesh>
          if (!mesh.isMesh) return
          mesh.geometry.dispose()
          const mat = mesh.material as InstanceType<typeof T.MeshBasicMaterial>
          mat.map?.dispose()
          mat.dispose()
        })
        studio.dispose()
        renderer.dispose()
        renderer.forceContextLoss()
        renderer.domElement.remove()
      }
    }).catch(onError)
    return () => {
      gone = true
      stop()
    }
  }, [lap, refLap, geo])
  return <div class="rp-scene" ref={box} role="img" aria-label="Repetición de la vuelta en tres dimensiones" />
}
