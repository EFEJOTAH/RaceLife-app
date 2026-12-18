// El escritor de pistas del programa de Windows: solo toca sus propias carpetas.
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

const { installTrack, listTracks, trackPath } = createRequire(import.meta.url)('../../../desktop/tracks.cjs')
const { stageSpec, visualsToml, mountOrder } = createRequire(import.meta.url)('../../../desktop/acr.cjs')
const content = mkdtempSync(join(tmpdir(), 'rl-tracks-'))
mkdirSync(join(content, 'tracks', 'rl_ajena'), { recursive: true })
writeFileSync(join(content, 'tracks', 'rl_ajena', 'x.kn5'), 'x')
afterAll(() => rmSync(content, { recursive: true, force: true }))

const data = new TextEncoder().encode('{"name":"Puerto"}')

describe('pistas de RaceLife en Assetto Corsa', () => {
  it('escribe la pista y la lista', () => {
    installTrack(content, 'rl_puerto', [{ path: 'racelife.json', data }, { path: 'ai/fast_lane.ai', data }])
    expect(existsSync(join(content, 'tracks', 'rl_puerto', 'ai', 'fast_lane.ai'))).toBe(true)
    expect(listTracks(content)).toEqual([{ name: 'Puerto', id: 'rl_puerto' }])
    expect(trackPath(content, 'rl_puerto')).toBeTruthy()
  })
  it('no pisa una carpeta que no es suya ni sale de la suya', () => {
    expect(() => installTrack(content, 'rl_ajena', [{ path: 'racelife.json', data }])).toThrow(/no es de RaceLife/)
    expect(trackPath(content, 'rl_ajena')).toBeUndefined()
    for (const path of ['../fuera.ini', 'data/../../x.ini', 'C:/x.ini', 'otra.exe']) expect(() => installTrack(content, 'rl_puerto', [{ path, data }])).toThrow(/no válida/)
    for (const id of ['imola', '../rl_x', 'rl_A']) expect(() => installTrack(content, id, [])).toThrow(/no válida/)
  })
  it('sin Assetto Corsa lo dice claro', () => {
    expect(() => listTracks(join(content, 'nada'))).toThrow(/Assetto Corsa/)
  })
})

describe('tramos de RaceLife en AC Rally', () => {
  it('la ficha apunta todo a la carpeta propia del tramo, sin tocar la del anfitrión', () => {
    const spec = stageSpec('RlPuerto', 'Puerto', 4.2)
    for (const to of Object.values(spec.Clone.Packages)) expect(to).toMatch(/^\/Game\/AcrXs\/Stages\/RlPuerto\//)
    expect(spec.Variants).toEqual([{ Row: 'RlPuertoFullForward', Template: 'WelesS4HafrenSouthFullForward', Name: 'Puerto', StageName: 'Puerto', Length: 4.2 }])
  })
  it('el asfalto cuenta como carretera y se ve como asfalto', () => {
    const toml = '[road]\nsurfaces = ["GD0+"]\n[materials]\nroad = "/Game/Data/x"\n[textured]\nroad = "/Game/Environments/Gravel"\n'
    expect(visualsToml(toml, false)).toContain('surfaces = ["GD0+", "TSD+"]')
    expect(visualsToml(toml, false)).toContain('MI_MunsterAsphalt1')
    expect(visualsToml(toml, true)).toContain('road = "/Game/Environments/Gravel"')
    expect(visualsToml(toml, false)).toContain('road = "/Game/Data/x"')
  })
  it('gana el mod del usuario con número de parche más alto, como en el juego', () => {
    expect(mountOrder('zz_racelife_registry_9_P', true)).toBeGreaterThan(mountOrder('pakchunk99-WrcgZZStageMenu_1_P', true))
    expect(mountOrder('pakchunk99-WrcgZZStageMenu_1_P', true)).toBeGreaterThan(mountOrder('zz_JJSEvo8Standalone2_P', false))
  })
})
