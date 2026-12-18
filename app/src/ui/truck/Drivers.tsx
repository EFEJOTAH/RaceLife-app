import { TruckIcon } from './TruckIcon'
// Tus camioneros contratados, leídos de la última partida guardada del juego.
import { useEffect, useState } from 'preact/hooks'
import type { TruckGame } from '../../truck/logbook'
import { dist, money, type Units } from '../../truck/units'
import { gameCompany, gameTruckById } from '../../truck/gameArt'

interface Place { company: string; city: string }
interface Driver {
  id: string; garage: string; city: string; truck: string; plate: string; odometer: number
  job: { cargo: string; from: Place; to: Place; km: number } | null
  trips: number; km: number; profit: number
}
type Result = { savedAt: number; drivers: Driver[] } | { error: string }
type Api = { drivers?: (game: string) => Promise<Result> }

/** «smokd_eel» → «Smokd eel»: la partida guarda los nombres internos del juego. */
const pretty = (token: string) => (token ? token.charAt(0).toUpperCase() + token.slice(1).replace(/_/g, ' ') : '—')

export function Drivers({ game, units }: { game: TruckGame; units: Units }) {
  const [data, setData] = useState<Result>()
  const [turn, setTurn] = useState(0)
  useEffect(() => {
    let alive = true
    setData(undefined)
    const api = (window as unknown as { petrolTruck?: Api }).petrolTruck
    if (!api?.drivers) { setData({ error: 'Solo funciona en la app de Windows.' }); return }
    api.drivers(game).then((r) => alive && setData(r), () => alive && setData({ error: 'No he podido leer la partida.' }))
    return () => { alive = false }
  }, [game, turn])
  const list = data && 'drivers' in data ? data.drivers : []
  return (
    <div class="td-main">
      <div class="td-table-head">
        <h2 class="td-title">Tus camioneros{list.length ? ` (${list.length})` : ''}</h2>
        <button type="button" class="td-ghost" onClick={() => setTurn(turn + 1)}>Actualizar</button>
      </div>
      {!data ? <p class="td-muted" role="status">Leyendo tu partida…</p>
        : 'error' in data ? <p class="td-muted" role="status">{data.error}</p>
        : !list.length ? <p class="td-muted">No tienes camioneros contratados en {game}.</p>
        : (
          <>
            <p class="td-muted">Partida guardada el {new Date(data.savedAt).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' })}. Se pone al día cada vez que el juego guarda.</p>
            <ul class="td-drivers">
              {list.map((d) => {
                const art = gameTruckById(d.truck)
                return (
                  <li key={d.id} class="td-card td-driver">
                    <div class="td-driver-head">
                      {art ? <img src={art} alt="" /> : <span class="td-driver-icon" aria-hidden="true"><TruckIcon name="camion" /></span>}
                      <div>
                        <h3>Conductor {d.id}</h3>
                        <small>Garaje de {pretty(d.garage)}</small>
                        <small>{[d.truck && pretty(d.truck.replace('.', ' ')), d.plate].filter(Boolean).join(', ') || 'Sin camión'}</small>
                      </div>
                    </div>
                    {d.job ? (
                      <div class="td-driver-job">
                        <img src={gameCompany(d.job.to.company)} alt="" onError={(e) => { e.currentTarget.hidden = true }} />
                        <div>
                          <b>{pretty(d.job.from.city)} → {pretty(d.job.to.city)}</b>
                          <small>{pretty(d.job.cargo)}, {dist(d.job.km, units)}</small>
                        </div>
                      </div>
                    ) : <p class="td-muted">Sin encargo ahora{d.city ? `, está en ${pretty(d.city)}` : ''}.</p>}
                    <dl>
                      <div><dt>Te ha dejado</dt><dd>{money(d.profit, game)}</dd></div>
                      <div><dt>Viajes registrados</dt><dd>{d.trips}</dd></div>
                      <div><dt>Recorrido</dt><dd>{dist(d.km, units)}</dd></div>
                    </dl>
                  </li>
                )
              })}
            </ul>
          </>
        )}
    </div>
  )
}
