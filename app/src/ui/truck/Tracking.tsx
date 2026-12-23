// Seguimiento: el encargo que llevas ahora, con el mapa, el cuadro del camión, la carga y los gastos.
import { useState } from 'preact/hooks'
import { gameCompany, gameTruck3d } from '../../truck/gameArt'
import type { Delivery, JobInfo } from '../../truck/logbook'
import { companyColor, trailerFor } from '../../truck/look'
import { dist, mass, money, num, volume } from '../../truck/units'
import { Cluster } from './Cluster'
import { MapCard } from './MapCard'
import { TruckArt } from './TruckArt'
import { TruckArtSetup } from './TruckArtSetup'
import { TruckIcon } from './TruckIcon'
import { progress, type View } from './truckShared'
import { useTruckImage } from './useTruckImage'

/** Logo de la empresa en el juego; si no está, sus iniciales con su color. */
function CompanyBadge({ name }: { name: string }) {
  const [missing, setMissing] = useState<string>()
  return name && missing !== name
    ? <img class="td-logo" src={gameCompany(name)} alt="" onError={() => setMissing(name)} />
    : <i class="td-logo" aria-hidden="true" style={{ background: companyColor(name) }}>{(name || '?').slice(0, 2).toUpperCase()}</i>
}

function Load({ view, trip }: { view: View; trip?: JobInfo | Delivery }) {
  const { game, sample, job, last, truck, units } = view
  const { render, photo, missing } = useTruckImage(truck)
  const pct = progress(job)
  const info = job?.info
  // el camión 3D va siempre con remolque, haya encargo o no; del portacoches no hay modelo
  const kind = trailerFor(sample?.trailer ?? '', trip?.cargo ?? '')
  const model = kind === 'coches' ? 'plataforma' : kind
  const closed = !!sample?.trailer && !['plataforma', 'gondola', 'contenedor', 'madera'].includes(kind)
  const scene = render && gameTruck3d(render, model, trip?.fromCompany, info?.cargoId, closed)
  return (
    <section class="td-card td-load">
      <h3>Carga del camión</h3>
      <dl>
        <div><dt>Camión</dt><dd>{truck || '—'}</dd></div>
        <div><dt>Matrícula</dt><dd>{sample?.plate || last?.plate || '—'}</dd></div>
        <div><dt>Peso</dt><dd>{trip ? mass(trip.massKg, units) : '—'}</dd></div>
      </dl>
      {scene ? (
        <>
          <div class="td-stage"><iframe class="td-3d" key={scene} src={scene} title={`${truck} con remolque de ${model}`} tabIndex={-1} /></div>
          {job && <div class="td-progress" role="progressbar" aria-label="Viaje" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} style={{ '--p': `${pct}%` }}><b>{pct} % del viaje</b></div>}
        </>
      ) : photo ? <img class="td-photo" src={photo.thumbUrl} alt={truck} title={photo.credit} />
        : <TruckArt truck={truck} game={game} company={info?.fromCompany ?? ''} cargo={info?.cargo ?? ''} pct={pct} trailer={info?.mode === 'camion' ? kind : undefined} />}
      {missing && <TruckArtSetup />}
    </section>
  )
}

/** De «Aceptado» a «Entregado», con el paso en el que vas marcado. */
function Steps({ view, trip }: { view: View; trip?: JobInfo | Delivery }) {
  const { job, sample, last, units: u } = view
  const info = job?.info
  // «cargado» lo dice el juego: hasta entonces vas de vacío a por la mercancía
  const loading = !!job && sample?.job?.loaded === false
  const reached = job ? (loading ? 2 : progress(job) >= 95 ? 4 : 3) : last?.status === 'entregado' ? 5 : 0
  const left = info?.plannedKm ? `, faltan ${dist(Math.max(0, info.plannedKm - job!.km), u)}` : ''
  const steps: [string, string | undefined][] = [
    ['Aceptado', trip && `${trip.cargo || 'Encargo'} en ${trip.fromCompany || trip.from}`],
    [loading ? 'Recoger la carga' : 'Cargado', trip?.from],
    ['En ruta', job && !loading ? `${dist(job.km, u)} recorridos${left}` : undefined],
    ['Llegando', trip?.to],
    ['Entregado', trip?.toCompany],
  ]
  return (
    <section class="td-card td-info">
      <h3>Estado del encargo</h3>
      <ol>
        {steps.map(([name, detail], i) => {
          const now = !!job && i === reached - 1
          return <li key={name} class={now ? 'now' : i < reached ? 'done' : ''} aria-current={now ? 'step' : undefined}><b>{name}</b><span>{detail}</span></li>
        })}
      </ol>
    </section>
  )
}

export function Tracking({ view, at }: { view: View; at?: [lat: number, lon: number] }) {
  const { game, sample, job, last, units: u } = view
  const info = job?.info
  // sin encargo en marcha se enseña el último
  const trip = info ?? last
  const spent = job ?? last
  const toGo = info && (sample?.ind && sample.ind.navKm > 0 ? sample.ind.navKm : Math.max(0, info.plannedKm - job!.km))
  return (
    <div class="td-main td-ruta">
      <MapCard view={view} at={at}>
        <h2 class="td-title">Encargo actual</h2>
        {info ? (
          <>
            <p class="td-arrival"><span>Hasta el destino</span><b>{dist(toGo!, u)}</b></p>
            <p class="td-od"><span><small>Origen</small>{info.from}</span><i aria-hidden="true"><TruckIcon name="camion" /></i><span><small>Destino</small>{info.to}</span></p>
          </>
        ) : <p class="td-wait">{sample ? 'Coge un encargo y aquí verás lo que te falta para llegar.' : `Abre ${game} y coge un encargo: aquí verás tu camión moverse por el mapa.`}</p>}
      </MapCard>
      {sample && <Cluster s={sample} u={u} job={job} />}
      <Load view={view} trip={trip} />
      <Steps view={view} trip={trip} />
      <section class="td-card td-order">
        <h3>Detalles</h3>
        {trip ? (
          <>
            <p class="td-party"><CompanyBadge name={trip.fromCompany} /><span><small>Recoges en</small>{trip.fromCompany || trip.from}</span></p>
            <p class="td-party"><CompanyBadge name={trip.toCompany} /><span><small>Entregas en</small>{trip.toCompany || trip.to}</span></p>
            <dl>
              <div><dt>Carga</dt><dd>{trip.cargo || '—'}</dd></div>
              <div><dt>Paga</dt><dd>{money(trip.income, game)}</dd></div>
            </dl>
          </>
        ) : <p class="td-muted">Sin encargo.</p>}
      </section>
      <section class="td-card td-costs">
        <h3>Gastos del viaje</h3>
        <dl>
          <div><dt>Combustible</dt><dd>{spent ? volume(spent.fuelL, u) : '—'}</dd></div>
          <div><dt>Peajes</dt><dd>{spent ? money(spent.tolls, game) : '—'}</dd></div>
          <div><dt>Multas</dt><dd>{spent ? money(spent.fines, game) : '—'}</dd></div>
          <div><dt>Daño de la carga</dt><dd>{spent ? `${num(spent.cargoDamage * 100, 1)} %` : '—'}</dd></div>
        </dl>
      </section>
    </div>
  )
}
