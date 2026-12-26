// Estadísticas › Álbum: un libro con un hueco por circuito. Ganar en uno da su pegatina, una sola, con la fecha de la primera victoria debajo.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { Result } from '../../domain/results'
import { spots, type Spot } from '../../domain/stickers'
import { fmtLapTime } from '../../domain/lapTime'
import { gone } from '../../lib/morph'
import { readLocal, writeLocal } from '../../lib/store'
import { classOf } from '../../domain/results'
import { Sticker } from './Sticker'
import { stickerPhoto } from './stickerPhoto'
import { shareOrDownload } from '../../lib/download'
import { artOf, PAGES, SHAPES } from './stickerSet'
import './stickers.css'

const SEEN = 'racelife.album'
const day = (at: number, month: 'long' | 'short' = 'long') => new Date(at).toLocaleDateString('es-ES', { day: 'numeric', month, year: 'numeric' })
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches
interface Page { title: string; keys: string[]; from: number }

/** Las páginas de siempre y, detrás, las de los circuitos que no tenían hueco y en los que has corrido. */
function pagesOf(all: Map<string, Spot>): Page[] {
  const known = new Set(PAGES.flatMap((p) => p.keys)), rest = [...all.keys()].filter((k) => !known.has(k)), more: typeof PAGES = []
  for (let i = 0; i < rest.length; i += 6) more.push({ title: 'Más circuitos', keys: rest.slice(i, i + 6) })
  return [...PAGES, ...more].map((p, i) => ({ ...p, from: i * 6 + 1 }))
}

function Slot({ id, n, spot, fresh, onOpen }: { id: string; n: number; spot?: Spot; fresh?: number; onOpen: (from: DOMRect) => void }) {
  const th = artOf(id, spot?.track ?? id)
  if (spot?.won) {
    return (
      <li class="slot won">
        <button type="button" class={fresh === undefined ? '' : 'fresh'} style={fresh === undefined ? undefined : { '--wait': `${350 + fresh * 260}ms` }} onClick={(e) => onOpen(e.currentTarget.getBoundingClientRect())} aria-label={`${th.name}, primera victoria el ${day(spot.won.at)}. Ver la pegatina en grande`}>
          <Sticker id={id} track={spot.track} />
        </button>
        <time dateTime={new Date(spot.won.at).toISOString()}>{day(spot.won.at, 'short')}</time>
      </li>
    )
  }
  return (
    <li class="slot">
      <span class="hole"><svg viewBox="0 0 240 240" aria-hidden="true"><path d={SHAPES[th.shape]} /></svg><i>{n}</i><b>{th.name}</b></span>
      <small>{spot?.best ? `Tu mejor puesto: ${spot.best}º` : spot ? 'Aún sin acabar' : ''}</small>
    </li>
  )
}

function Leaf({ page, side, all, fresh, onOpen }: { page?: Page; side: 'l' | 'r'; all: Map<string, Spot>; fresh: string[]; onOpen: (id: string, from: DOMRect) => void }) {
  return (
    <section class={`leaf ${side}`} aria-label={page?.title}>
      {page && <><h3>{page.title}</h3>
        <ul>{page.keys.map((k, i) => <Slot key={k} id={k} n={page.from + i} spot={all.get(k)} fresh={fresh.includes(k) ? fresh.indexOf(k) : undefined} onOpen={(from) => onOpen(k, from)} />)}</ul>
      </>}
    </section>
  )
}

/** La pegatina en la mano: se inclina con el ratón, el dedo o el giroscopio y la luz le corre por encima. */
function InHand({ id, spot, from, onClose }: { id: string; spot: Spot; from?: DOMRect; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), hand = useRef<HTMLDivElement>(null), won = spot.won!, th = artOf(id, spot.track)
  const [photo, setPhoto] = useState<'busy' | 'failed'>()
  const share = async () => {
    setPhoto('busy')
    try {
      await shareOrDownload(`pegatina-${id}.png`, await stickerPhoto(id, spot))
      setPhoto(undefined)
    } catch { setPhoto('failed') }
  }
  useLayoutEffect(() => {
    ref.current!.showModal()
    if (!from || still()) return
    // sale de su hueco del álbum y crece hasta la mano
    const to = hand.current!.getBoundingClientRect(), x = from.x + from.width / 2 - to.x - to.width / 2, y = from.y + from.height / 2 - to.y - to.height / 2
    ref.current!.style.overflow = 'visible' // mientras vuela, la ventana no la recorta
    const fly = hand.current!.animate({ transform: [`translate(${x}px, ${y}px) scale(${from.width / to.width}) rotate(-2deg)`, 'none'] }, { duration: 420, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' })
    fly.onfinish = () => { if (ref.current) ref.current.style.overflow = '' }
  }, [])
  return (
    <dialog ref={ref} class="in-hand" aria-label={`Pegatina de ${th.name}`} onClose={(e) => void gone(e.currentTarget, onClose)} onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}>
      <div class="held" ref={hand}><Sticker id={id} track={spot.track} big /></div>
      <p class="when">{day(won.at)}</p>
      <h2>{spot.track}</h2>
      <dl>
        {([['Coche', won.car], ['Categoría', classOf(won.cls).label], ['Vueltas', won.laps || ''], ['Mejor vuelta', won.lap > 0 ? fmtLapTime(won.lap) : ''], ['Victorias aquí', spot.wins], ['Juego', won.game]] as const).filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
      <div class="actions">
        <button type="button" disabled={photo === 'busy'} onClick={() => void share()}>{photo === 'busy' ? 'Creando la imagen…' : 'Compartir como imagen'}</button>
        <button type="button" class="primary" onClick={() => ref.current?.close()}>Volver al álbum</button>
      </div>
      {photo === 'failed' && <p class="notice bad" role="alert">No se pudo crear la imagen. Vuelve a intentarlo.</p>}
      <small class="photo-by">Grabado hecho a partir de <a href={th.photo.page} target="_blank" rel="noreferrer">una foto de {th.photo.by}</a>, {th.photo.licurl ? <a href={th.photo.licurl} target="_blank" rel="noreferrer">{th.photo.lic}</a> : th.photo.lic}</small>
    </dialog>
  )
}

export function Album({ results }: { results: Result[] }) {
  const all = spots(results), pages = pagesOf(all), won = [...all.values()].filter((s) => s.won)
  const book = useRef<HTMLDivElement>(null), leaf = useRef<HTMLDivElement>(null)
  const [wide, setWide] = useState(true) // con sitio, el libro se abre a dos páginas
  const step = wide ? 2 : 1, last = Math.ceil(pages.length / step) * step - step
  // las que has ganado desde la última vez que lo abriste se pegan delante de ti
  const [fresh] = useState(() => {
    const seen = (readLocal(SEEN) ?? {}) as Record<string, number>
    return won.filter((s) => seen[s.key] !== s.won!.at).sort((a, b) => a.won!.at - b.won!.at).map((s) => s.key)
  })
  const [at, setAt] = useState(() => Math.max(0, pages.findIndex((p) => p.keys.includes(fresh.at(-1) ?? won.at(-1)?.key ?? ''))))
  const [turn, setTurn] = useState<{ from: number; dir: 1 | -1 }>()
  const [held, setHeld] = useState<{ id: string; from: DOMRect }>()
  const here = Math.min(last, Math.floor(at / step) * step)
  useEffect(() => writeLocal(SEEN, Object.fromEntries(won.map((s) => [s.key, s.won!.at]))), [results])
  useLayoutEffect(() => {
    const look = new ResizeObserver(([e]) => setWide(e.contentRect.width >= 836))
    look.observe(book.current!)
    return () => look.disconnect()
  }, [])
  const go = (to: number) => {
    const next = Math.max(0, Math.min(last, Math.floor(to / step) * step))
    if (next === here) return
    if (!still()) setTurn({ from: here, dir: next > here ? 1 : -1 })
    setAt(next)
  }
  // la hoja gira por el lomo; si pasas otra antes de que caiga, empieza la nueva
  useLayoutEffect(() => {
    if (!turn || !leaf.current) return
    const [a, b] = turn.dir > 0 ? [0, wide ? -180 : -100] : [wide ? 180 : -100, 0]
    const flat = (deg: number) => `rotateY(${deg}deg)`
    const move = leaf.current.animate({ transform: [flat(a), flat(b)] }, { duration: wide ? 620 : 420, easing: 'cubic-bezier(0.45, 0.05, 0.2, 1)', fill: 'both' })
    move.onfinish = () => setTurn(undefined)
    return () => move.cancel()
  }, [turn])
  const swipe = useRef<{ x: number; y: number } | undefined>(undefined)
  const side = (i: number, s: 'l' | 'r') => <Leaf key={i} page={pages[i]} side={s} all={all} fresh={turn ? [] : fresh} onOpen={(id, from) => setHeld({ id, from })} />
  // con la hoja en el aire se ve, debajo, lo que ya ha dejado al descubierto
  const [left, right] = !turn ? [here, here + 1] : turn.dir > 0 ? [turn.from, here + 1] : [here, turn.from + 1]
  const spot = held && all.get(held.id)
  return (
    <div class="album">
      <div class="album-top">
        <p><b>{won.length}</b> de {pages.length > PAGES.length ? pages.reduce((n, p) => n + p.keys.length, 0) : PAGES.length * 6} pegatinas<small>{won.length ? 'Cada circuito tiene la suya: se queda la fecha de tu primera victoria.' : 'Gana una carrera en tu categoría y se pega aquí la de ese circuito.'}</small></p>
        <div class="album-turn">
          <button type="button" aria-label="Página anterior" disabled={here === 0} onClick={() => go(here - step)}>‹</button>
          <select aria-label="Ir a la página" value={here} onChange={(e) => go(Number(e.currentTarget.value))}>
            {pages.map((p, i) => i % step === 0 && <option key={i} value={i}>{p.title}{wide && pages[i + 1] ? ` y ${pages[i + 1].title}` : ''}</option>)}
          </select>
          <button type="button" aria-label="Página siguiente" disabled={here === last} onClick={() => go(here + step)}>›</button>
        </div>
      </div>
      <div class={`book ${wide ? 'wide' : ''}`} ref={book}
        onPointerDown={(e) => { if (e.pointerType !== 'mouse') swipe.current = { x: e.clientX, y: e.clientY } }}
        onPointerUp={(e) => {
          const s = swipe.current
          swipe.current = undefined
          if (!s) return
          const dx = e.clientX - s.x
          if (Math.abs(dx) > 46 && Math.abs(dx) > 2 * Math.abs(e.clientY - s.y)) go(here + (dx < 0 ? step : -step))
        }}>
        {wide ? <>{side(left, 'l')}{side(right, 'r')}</> : side(turn && turn.dir < 0 ? turn.from : here, 'r')}
        {turn && (
          <div class={`turning ${wide && turn.dir < 0 ? 'from-left' : ''}`} ref={leaf} aria-hidden="true">
            {wide ? (turn.dir > 0 ? <>{side(turn.from + 1, 'r')}<div class="back">{side(here, 'l')}</div></> : <>{side(turn.from, 'l')}<div class="back">{side(here + 1, 'r')}</div></>)
              : side(turn.dir > 0 ? turn.from : here, 'r')}
          </div>
        )}
      </div>
      {spot?.won && <InHand id={held!.id} from={held!.from} spot={spot} onClose={() => setHeld(undefined)} />}
    </div>
  )
}
