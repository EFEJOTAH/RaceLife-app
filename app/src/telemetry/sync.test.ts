import { afterEach, beforeEach, expect, test, vi } from 'vitest'

type Cb = (x: any) => void
let event: Cb
let sync: ReturnType<typeof vi.fn>
let mod: typeof import('./sync')
const game = (name: string) => mod.SYNC_GAMES.find((g) => g.name === name)!

beforeEach(async () => {
  vi.resetModules()
  vi.useFakeTimers()
  sync = vi.fn(async () => ({}))
  vi.stubGlobal('window', {
    petrolTelemetry: {
      onPacket: () => () => {},
      onUdp: () => () => {},
      onEvent: (cb: Cb) => ((event = cb), () => {}),
      sync,
    },
  })
  mod = await import('./sync')
  mod.watchSync()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

test('si ya llegan datos no reconecta', async () => {
  event({ type: 'truck', game: 'ETS2' })
  expect((await mod.syncGame(game('Euro Truck Simulator 2'))).ok).toBe(true)
  expect(sync).not.toHaveBeenCalled()
})

test('reconecta y da por bueno cuando llega la primera muestra', async () => {
  const result = mod.syncGame(game('iRacing'))
  await vi.advanceTimersByTimeAsync(1000)
  event({ type: 'sample', game: 'iRacing' })
  await vi.advanceTimersByTimeAsync(500)
  expect((await result).ok).toBe(true)
  expect(sync).toHaveBeenCalledWith(['iracing'])
})

test('que el juego esté abierto no cuenta como recibir datos', async () => {
  const result = mod.syncGame(game('RaceRoom'))
  event({ type: 'status', game: 'RaceRoom' })
  await vi.advanceTimersByTimeAsync(9000)
  expect(await result).toMatchObject({ ok: false, text: expect.stringContaining('Sin datos') })
})

test('BeamNG se configura solo', async () => {
  ;(window as any).petrolTelemetry.setupBeamng = async () => 'done'
  expect(await mod.syncGame(game('BeamNG.drive'))).toMatchObject({ ok: true, text: expect.stringContaining('Configurado') })
  expect(sync).not.toHaveBeenCalled()
})

test('todos los simuladores tienen guía', () => {
  for (const g of mod.SYNC_GAMES) expect(mod.GUIDES[g.name]?.steps.length, g.name).toBeGreaterThan(1)
})

test('puerto ocupado', async () => {
  sync.mockResolvedValue({ rbr: 'port' })
  expect((await mod.syncGame(game('Richard Burns Rally'))).text).toContain('puerto')
})

test('no reinicia un lector que está grabando otro juego', async () => {
  event({ type: 'sample', game: 'Le Mans Ultimate' })
  const result = mod.syncGame(game('rFactor 2'), 500)
  await vi.advanceTimersByTimeAsync(1000)
  expect((await result).ok).toBe(false)
  expect(sync).not.toHaveBeenCalled()
})
