import { getMeta } from '../db/repo'

/** Botón «Sincronizar» de cada simulador: reconecta sus fuentes de datos y comprueba si llega algo. */
export type SyncGame = { name: string; sources: string[]; help: string }

export type Guide = { steps: string[]; link?: { label: string; url: string } }
const NOTHING = (game: string): Guide => ({ steps: [
  `Abre ${game} con RaceLife abierto.`,
  'Entra a conducir: en los menús o en pausa el juego no manda datos.',
  'Espera unos segundos y pulsa «Probar otra vez».',
  'Si sigue igual, cierra el juego y RaceLife, abre primero RaceLife y luego el juego.',
] })
const SIMHUB = (game: string): Guide => ({ link: { label: 'Descargar SimHub (gratis)', url: 'https://www.simhubdash.com/download-2/' }, steps: [
  'Descarga SimHub con el botón de abajo e instálalo (siguiente, siguiente).',
  `Abre SimHub, ve a «Games», elige ${game} y acepta cuando te ofrezca instalar su plugin en el juego.`,
  `Abre ${game}. Saldrá un aviso de «funciones avanzadas del SDK»: pulsa Aceptar.`,
  'Súbete al camión y arranca una partida: en los menús no manda datos.',
  'Vuelve aquí y pulsa «Probar otra vez».',
] })
const RF2 = 'https://github.com/TheIronWolfModding/rF2SharedMemoryMapPlugin#readme'
export const GUIDES: Record<string, Guide> = {
  'Assetto Corsa': NOTHING('Assetto Corsa'),
  'Assetto Corsa Competizione': NOTHING('Assetto Corsa Competizione'),
  'Assetto Corsa Rally': NOTHING('Assetto Corsa Rally'),
  'Assetto Corsa EVO': NOTHING('Assetto Corsa EVO'),
  iRacing: NOTHING('iRacing'),
  RaceRoom: NOTHING('RaceRoom'),
  'rFactor 2': { link: { label: 'Descargar el plugin', url: RF2 }, steps: [
    'Descarga «rFactor2SharedMemoryMapPlugin64.dll» con el botón de abajo.',
    'Cópialo en la carpeta del juego, dentro de Bin64\\Plugins.',
    'Abre rFactor 2, ve a Settings → Plugins, ponlo en On y reinicia el juego.',
    'Entra en pista con el coche y pulsa «Probar otra vez».',
  ] },
  'Le Mans Ultimate': { link: { label: 'Cómo va el plugin', url: RF2 }, steps: [
    'Abre Le Mans Ultimate y busca en los ajustes la opción de plugins o memoria compartida. Actívala.',
    'Si tu versión no la trae, instala el plugin con el botón de abajo (es el mismo de rFactor 2).',
    'Reinicia el juego, entra en pista y pulsa «Probar otra vez».',
  ] },
  'Richard Burns Rally': { steps: [
    'Necesitas el plugin NGP (viene con RallySimFans).',
    'En el juego entra en Plugins → NGP y pulsa U para encender la telemetría UDP.',
    'Pon la dirección 127.0.0.1 y el puerto 6777.',
    'Si usas SimHub o MOZA Pit House, en RichardBurnsRally.ini pon: udpTelemetryEndpoints=127.0.0.1:6776,127.0.0.1:6777',
    'Empieza un tramo y pulsa «Probar otra vez».',
  ] },
  'BeamNG.drive': { steps: [
    'Abre BeamNG una vez y ciérralo, para que cree sus ajustes.',
    'Pulsa «Probar otra vez»: RaceLife activa la telemetría por ti.',
    'Si no puede, hazlo a mano: en el juego, Opciones → Otros → Protocolos.',
    'Enciende OutGauge con IP 127.0.0.1 y puerto 4444.',
    'Enciende MotionSim (u OutSim) con IP 127.0.0.1 y puerto 4445.',
    'Ponte a conducir y pulsa «Probar otra vez».',
  ] },
  'Euro Truck Simulator 2': SIMHUB('Euro Truck Simulator 2'),
  'American Truck Simulator': SIMHUB('American Truck Simulator'),
  'Gran Turismo 7': { steps: [
    'Conecta la PlayStation y este PC a la misma red.',
    'En la consola: Ajustes → Red → Ver estado de conexión. Apunta la «Dirección IP».',
    'En RaceLife: Ajustes → Telemetría → «IP de tu PlayStation» y escríbela.',
    'Abre Gran Turismo 7, entra en pista y pulsa «Probar otra vez».',
  ] },
}

const RUNNING = 'Abre el juego y entra a conducir: en los menús no manda datos.'
export const SYNC_GAMES: SyncGame[] = [
  { name: 'Assetto Corsa', sources: ['ac', 'shm'], help: RUNNING },
  { name: 'Assetto Corsa Competizione', sources: ['shm'], help: RUNNING },
  { name: 'Assetto Corsa Rally', sources: ['shm'], help: RUNNING },
  { name: 'Assetto Corsa EVO', sources: ['shm'], help: RUNNING },
  { name: 'iRacing', sources: ['iracing'], help: RUNNING },
  { name: 'RaceRoom', sources: ['r3e'], help: RUNNING },
  { name: 'rFactor 2', sources: ['rf2'], help: `Activa el plugin «rF2 Shared Memory Map» en el juego. ${RUNNING}` },
  { name: 'Le Mans Ultimate', sources: ['rf2'], help: `Activa el plugin «rF2 Shared Memory Map» en el juego. ${RUNNING}` },
  { name: 'Richard Burns Rally', sources: ['rbr'], help: 'En Plugins → NGP activa la telemetría UDP a 127.0.0.1, puerto 6777, y entra en un tramo.' },
  { name: 'BeamNG.drive', sources: ['beamng'], help: 'En Opciones → Otros → Protocolos activa OutGauge (127.0.0.1:4444) y MotionSim u OutSim (127.0.0.1:4445).' },
  { name: 'Euro Truck Simulator 2', sources: ['truck'], help: `Hace falta SimHub con su plugin puesto en el juego, y aceptar las funciones avanzadas del SDK. ${RUNNING}` },
  { name: 'American Truck Simulator', sources: ['truck'], help: `Hace falta SimHub con su plugin puesto en el juego, y aceptar las funciones avanzadas del SDK. ${RUNNING}` },
  { name: 'Gran Turismo 7', sources: [], help: 'El PC y la consola en la misma red, con la IP de la consola bien puesta.' },
]

const TRUCKS: Record<string, string> = { ETS2: 'Euro Truck Simulator 2', ATS: 'American Truck Simulator' }
const UDP: Record<string, string> = { gauge: 'BeamNG.drive', sim: 'BeamNG.drive', rbr: 'Richard Burns Rally' }

const seen = new Map<string, number>()
const FRESH_MS = 5000
let listening = false
function listen(): void {
  const b = window.petrolTelemetry
  if (!b || listening) return
  listening = true
  const mark = (game?: string) => game && seen.set(game, Date.now())
  b.onPacket(() => mark('Assetto Corsa'))
  b.onUdp?.((m) => mark(UDP[m.tag]))
  b.onEvent((e) => {
    // los avisos de «status» solo dicen que el juego está abierto, no que lleguen datos
    if (e.type === 'truck') mark(TRUCKS[e.game])
    else if (e.type === 'sample' || e.type === 'lap') mark(e.game)
  })
}

export const receiving = (name: string): boolean => Date.now() - (seen.get(name) ?? -Infinity) < FRESH_MS

export type SyncResult = { ok: boolean; text: string }

export async function syncGame(game: SyncGame, waitMs = 8000): Promise<SyncResult> {
  const bridge = window.petrolTelemetry
  if (!bridge) return { ok: false, text: 'Solo funciona en la app de Windows.' }
  listen()
  const ok = { ok: true, text: 'Recibiendo datos' }
  if (receiving(game.name)) return ok
  if (game.name === 'BeamNG.drive' && bridge.setupBeamng) {
    const setup = await bridge.setupBeamng().catch(() => undefined)
    if (setup === 'done') return { ok: true, text: 'Configurado. Abre BeamNG y ponte a conducir.' }
    if (setup === 'running') return { ok: false, text: 'Cierra BeamNG y pulsa «Probar otra vez»: lo configuro yo.' }
    if (setup === 'other') return { ok: false, text: 'BeamNG ya manda su telemetría a otro programa y no se lo quiero quitar.' }
  }
  // un lector compartido no se reinicia mientras otro de sus juegos está mandando datos: se cortaría su grabación
  const shared = SYNC_GAMES.filter((g) => receiving(g.name)).flatMap((g) => g.sources)
  const ids = game.sources.filter((id) => !shared.includes(id))
  if (!game.sources.length) {
    const ip = (await getMeta<string>('gt7Ip'))?.trim()
    if (!ip) return { ok: false, text: 'Falta la IP de tu PlayStation: ponla abajo.' }
    bridge.setGt7Ip?.(ip)
  } else if (ids.length) {
    if (!bridge.sync) return { ok: false, text: 'Esta versión de la app de Windows no puede reconectar: actualízala.' }
    let problems: Record<string, string>
    try {
      problems = await bridge.sync(ids)
    } catch {
      return { ok: false, text: 'No se pudo reconectar. Cierra y abre RaceLife.' }
    }
    if (problems.truck) return { ok: false, text: `El lector se ha cerrado. ${game.help}` }
    if (Object.values(problems).includes('port')) return { ok: false, text: 'Otro programa está usando el puerto de este juego (¿SimHub o MOZA Pit House?).' }
    if (Object.values(problems).includes('reader')) return { ok: false, text: 'El lector de este juego no arranca. Cierra y abre RaceLife.' }
  }
  for (const end = Date.now() + waitMs; Date.now() < end; ) {
    await new Promise((r) => setTimeout(r, 250))
    if (receiving(game.name)) return ok
  }
  return { ok: false, text: `Sin datos. ${game.help}` }
}

/** Empieza a apuntar qué juegos mandan datos; la pantalla lo llama al abrirse. */
export const watchSync = listen
