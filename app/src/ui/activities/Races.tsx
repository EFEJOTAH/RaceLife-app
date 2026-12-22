// Estadísticas › Carreras: el palmarés, las copas y la clasificación final de cada qualy y carrera que se haya corrido.
import { useState } from 'preact/hooks'
import './races.css'
import { deleteResults, listResults } from '../../db/repo'
import { career, classOf, classPlace, classSize, cups, weekends, type Result, type Weekend } from '../../domain/results'
import { fmtLapTime } from '../../domain/lapTime'
import { useLive } from '../session/useLive'
import { Tower, type TowerCar } from '../live/Live'

const SHORT: Record<string, string> = { hyper: 'HY', lmp2: 'LMP2', lmp3: 'LMP3' }
const day = (at: number) => new Date(at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })

/** Las copas son renders 3D de scripts/render-trophies.py; sin ganar, apagada. */
const Trophy = ({ pos, off }: { pos: number; off?: boolean }) => (
  <img class={`trophy ${off ? 'off' : ''}`} src={`${import.meta.env.BASE_URL}art/trophies/cup-${pos}.webp`} width="320" height="420" alt="" />
)

const ClassPlate = ({ cls }: { cls: string }) => {
  const k = classOf(cls)
  return <span class={`plate ${k.key}`} title={k.label}>{SHORT[k.key] ?? (k.label.replace(/^LM(?=GT)/, '') || '—')}</span>
}

/** La clasificación final con la misma torre que «Sesión»: la carrera guarda la distancia al líder y el intervalo sale de ahí. */
function Table({ result }: { result: Result }) {
  const race = result.kind === 'race'
  const cars: TowerCar[] = result.rows.map((r, i) => {
    const ahead = result.rows[i - 1]
    return {
      ...r, id: i, place: i + 1, last: 0, pit: false, x: 0, z: 0, tyre: r.tyre ?? '',
      gap: r.gap ?? 0, int: ahead ? (r.gap ?? 0) - (ahead.gap ?? 0) : 0, intLaps: ahead ? (r.gapLaps ?? 0) - (ahead.gapLaps ?? 0) : 0,
      out: r.fin === 2 ? 'AB' : r.fin === 3 ? 'DSQ' : undefined,
    }
  })
  return (
    <div class="live sheet">
      <Tower cars={cars} race={race} final title={`${race ? 'Carrera' : 'Qualy'} · ${result.done ? 'clasificación final' : 'sin terminar'}`} />
    </div>
  )
}

/** Mi resultado en una sesión: puesto en la clase y de cuántos. */
function Mine({ label, result }: { label: string; result: Result }) {
  const m = result.rows.find((r) => r.me)
  if (!m) return <>{label}</>
  const pos = classPlace(result.rows, m)
  const out = m.fin === 2 ? 'AB' : m.fin === 3 ? 'DSQ' : undefined
  const medal = result.kind === 'race' && result.done && !out && pos <= 3 ? `p${pos}` : ''
  return (
    <>
      <span class={`myplace ${medal}`}>{out ?? pos}</span>
      <span>{label}<small>{out ? '' : ` de ${classSize(result.rows, m)}`}{result.done ? '' : ' · sin terminar'}</small></span>
    </>
  )
}

const sector = (ms: number) => (ms < 60_000 ? (ms / 1000).toFixed(3) : fmtLapTime(ms))

/** Mi vuelta a vuelta de una sesión: la mejor en morado y lo que se va cada una. */
function Laps({ result }: { result: Result }) {
  const laps = result.laps ?? []
  const times = laps.filter((l) => l.ms > 0).map((l) => l.ms)
  if (!laps.length) return <p class="hint nolaps">Esta sesión se guardó sin el vuelta a vuelta. Las próximas lo tendrán.</p>
  const best = Math.min(...times)
  const secs = laps.some((l) => l.s)
  return (
    <div class="laps">
      <table>
        <caption>{result.kind === 'race' ? 'Carrera' : 'Qualy'} · vuelta a vuelta</caption>
        <thead><tr><th>Vuelta</th><th>Tiempo</th><th>Diferencia</th>{secs && <><th>S1</th><th>S2</th><th>S3</th></>}</tr></thead>
        <tbody>
          {laps.map((l) => (
            <tr key={l.n} class={l.ms === best ? 'lap-top' : ''}>
              <td>{l.n}</td>
              <td><b>{l.ms > 0 ? fmtLapTime(l.ms) : 'Sin tiempo'}</b></td>
              <td>{l.ms > best ? `+${((l.ms - best) / 1000).toFixed(3)}` : '—'}</td>
              {secs && [0, 1, 2].map((i) => <td key={i}>{l.s ? sector(l.s[i]) : '—'}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Meeting({ meeting }: { meeting: Weekend }) {
  const [open, setOpen] = useState<'race' | 'quali' | 'race-laps' | 'quali-laps'>()
  const main = (meeting.race ?? meeting.quali)!
  const car = main.rows.find((r) => r.me)
  const shown = (open === 'race' || open === 'quali') && meeting[open]
  const lapsOf = open?.endsWith('-laps') && meeting[open.slice(0, -5) as 'race' | 'quali']
  const remove = () => {
    if (confirm(`¿Borrar los resultados de ${main.track} (${day(main.at)})? No se puede deshacer.`)) {
      void deleteResults([meeting.quali?.id, meeting.race?.id].filter((id): id is string => !!id))
    }
  }
  return (
    <li class="meeting">
      <div class="head">
        <div class="where">
          <b>{main.track}</b>
          <small>{day(main.at)} · {main.game}{car ? ` · ${car.car.replace(/:[A-Z]+$/, '')}` : ''}</small>
        </div>
        {(['quali', 'race'] as const).map((k) => meeting[k] && (
          <button type="button" class="session" aria-expanded={open === k} onClick={() => setOpen(open === k ? undefined : k)}>
            <Mine label={k === 'race' ? 'Carrera' : 'Qualy'} result={meeting[k]!} />
          </button>
        ))}
        {(['quali', 'race'] as const).map((k) => {
          const best = meeting[k]?.rows.find((r) => r.me)?.best ?? 0
          const id = `${k}-laps` as const
          return best > 0 && (
            <button type="button" class="session mybest" aria-expanded={open === id} onClick={() => setOpen(open === id ? undefined : id)}>
              <span>{fmtLapTime(best)}<small>Mejor {k === 'race' ? 'en carrera' : 'en qualy'} <i aria-hidden="true">▾</i></small></span>
            </button>
          )
        })}
        <button type="button" class="remove" aria-label={`Borrar ${main.track}`} onClick={remove}>Borrar</button>
      </div>
      {shown && <Table result={shown} />}
      {lapsOf && <Laps result={lapsOf} />}
    </li>
  )
}

export function Races() {
  const results = useLive(listResults)
  if (!results) return null
  const c = career(results)
  const list = weekends(results)
  const shelf = cups(results)
  return (
    <div class="races">
      <ol class="cups" aria-label="Copas">
        {([['p2', 'Segundos', c.seconds], ['p1', 'Victorias', c.wins], ['p3', 'Terceros', c.thirds]] as const).map(([cls, label, n]) => (
          <li class={cls}><Trophy pos={Number(cls[1])} off={!n} /><b>{n}</b><span>{label}</span></li>
        ))}
      </ol>
      <dl class="numbers">
        {([['Carreras', c.races], ['Podios', c.podiums], ['Poles', c.poles], ['Vueltas rápidas', c.fastest], ['Mejor puesto', c.best ? `${c.best}º` : '—'], ['Puestos ganados', c.gained > 0 ? `+${c.gained}` : c.gained], ['Abandonos', c.retired]] as const).map(([k, v]) => (
          <div><dt>{k}</dt><dd>{v}</dd></div>
        ))}
      </dl>

      {shelf.length > 0 && (
        <>
          <h2>Tus copas <small>{shelf.length}</small></h2>
          <ul class="won-cups">
            {shelf.map((x) => (
              <li key={x.id} class={`p${x.pos}`}>
                <Trophy pos={x.pos} />
                <b>{x.pos}º <ClassPlate cls={x.cls} /></b>
                <span>{x.track}</span>
                <small>{day(x.at)}</small>
              </li>
            ))}
          </ul>
        </>
      )}

      <h2>Resultados</h2>
      {list.length === 0 ? (
        <p class="hint">Tu próxima qualy y carrera se guardan aquí solas, con la clasificación completa.</p>
      ) : (
        <ul class="meetings">{list.map((w) => <Meeting key={(w.race ?? w.quali)!.id} meeting={w} />)}</ul>
      )}
    </div>
  )
}
