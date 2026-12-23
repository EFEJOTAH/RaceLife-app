// Tramos para Assetto Corsa Rally. Encadena las herramientas de acr-extrastages (compiladas en
// %USERPROFILE%\RaceLife-acr) sobre el tramo que genera la página, y deja el mod en la carpeta del juego del usuario.
// Cada tramo es un contenedor propio (zz_racelife_s_…); el menú se rehace con todos en zz_racelife_registry_9_P.
// upstream está parcheado para la build 26756580 del juego: en tools/acr-ref/Splines.cs, SlotSplineCurves = 2 y SlotMetaData = 0.
const fs = require('node:fs')
const path = require('node:path')
const { execFile } = require('node:child_process')

const ID = /^Rl[A-Za-z0-9]{1,30}$/
const REGISTRY = 'zz_racelife_registry_9_P'
const container = (id) => `zz_racelife_s_${id.toLowerCase()}_9_P`
const PARTS = ['.utoc', '.ucas', '.pak']
const VANILLA = /^(global|pakchunk\d+(optional)?-Windows)$/i
const HOST = 'WalesS4HafrenSouth'
const REGISTRY_ASSET = 'acr/Content/Data/Gameplay/PhysicalMaterials/DA_PhysMaterialsMappingCommon.uasset'
const PACE = 'Data/Pacenote/Tables'

/** La ficha que acr-additive usa para clonar el tramo anfitrión (Hafren South) y apuntarlo en el menú. */
function stageSpec(id, name, km) {
  const at = `/Game/AcrXs/Stages/${id}`
  return {
    Id: id,
    Stage: id,
    SkySection: 'spain',
    Level: `${at}/${id}`,
    Location: { Row: 'RaceLife', Template: 'Wales', Name: 'RaceLife', Description: 'Tramos de carreteras reales creados con RaceLife.' },
    Track: { Template: HOST, Name: name },
    Variants: [{ Row: `${id}FullForward`, Template: 'WelesS4HafrenSouthFullForward', Name: name, StageName: name, Length: km }],
    Clone: {
      Packages: {
        [`/Game/Levels/${HOST}`]: `${at}/${id}`,
        [`/Game/Environments/${HOST}/DataAssets/DA_${HOST}BakedData`]: `${at}/DA_${id}BakedData`,
        [`/Game/${PACE}/DT_PacenoteHafrenSouthForward`]: `${at}/DT_Pacenote${id}Forward`,
      },
      Objects: { [HOST]: id, [`DA_${HOST}BakedData`]: `DA_${id}BakedData`, DT_PacenoteHafrenSouthForward: `DT_Pacenote${id}Forward` },
    },
    Menu: { Images: true },
  }
}

const ENV = '/Game/Environments/'
const BUILDINGS = '/Game/Props/AlsaceBuildings/'
const GRASS = `${ENV}WalesS4HafrenSouth/TerrainMaterialInstances/MI_Terrain9MatBlend1001`
/** Con qué material del juego se pinta cada clase de objeto (la clase sale del firme de choque, ver tramos/acr.ts). */
const SKINS = {
  concrete: `${BUILDINGS}FraMunBldDureidA/MI_FraMunBldDureidAPlaster01a`,
  rock: `${ENV}AlsaceS4Saverne/TileableMaterialsInstances/MI_AlsaceParkingSpaceWall0203`,
  plastic: `${BUILDINGS}FraMunBldHouseA/MI_FraMunBldHouseARoof01`, // tejados (su firme es «barrera de plástico»)
  metal: `${ENV}MonteCarloS2Sisteron/TileableMaterials/MI_SisteronConcrete01`,
  wood: `${BUILDINGS}FraMunBldKwasen/MI_FraMunBldKwasenWood`,
  trunks: `${BUILDINGS}FraMunBldKwasen/MI_FraMunBldKwasenWood`,
  other: GRASS, // copas y setos
}

/** visuals.toml de upstream con lo nuestro: el asfalto también es carretera (y se ve como asfalto), los postes no van de color y las casas llevan materiales de verdad. */
function visualsToml(text, unpaved, scenery) {
  const mat = (m) => `"/Game/Data/Gameplay/PhysicalMaterials/${m}"`
  const tarmac = '"/Game/Environments/AlsaceS2Munster/AsphaltMaterial/MI_MunsterAsphalt1"'
  return Object.entries(SKINS)
    .reduce((out, [cls, skin]) => out.replace(new RegExp(`^${cls} = .*$`, 'm'), `${cls} = "${skin}"`), text)
    .replace(/^road = "\/Game\/Environments\/.*$/m, (line) => (unpaved ? line : `road = ${tarmac}`))
    .replace(/^surfaces = .*$/m, 'surfaces = ["GD0+", "TSD+"]')
    .replace(/^spacing_m = .*$/m, `spacing_m = ${scenery ? 100000 : 30}`)
    .replace(/^posts = .*$/m, `posts = ${mat('MI_WallConcrete')}`)
    .replace(/^gates = .*$/m, `gates = ${mat('MI_WallConcrete')}`)
}

/** Prioridad con la que Unreal monta un contenedor: la carpeta del juego suma 3 (la del usuario 1) y «_N_P», 100·(N+1). */
function mountOrder(name, userFolder) {
  const patch = /_(?:(\d+)_)?P$/i.exec(name)
  return (userFolder ? 1 : 3) + (patch ? 100 * (patch[1] ? Number(patch[1]) + 1 : 1) : 0)
}

/** Windows no deja tocar los archivos que el juego tiene abiertos. */
const busy = (e) => (e.code === 'EBUSY' || e.code === 'EPERM' ? new Error('Cierra Assetto Corsa Rally y vuelve a intentarlo.') : e)

function createAcr({ root, game, paks }) {
  const up = path.join(root, 'upstream')
  const tool = (name) => path.join(up, 'tools', name, 'bin', 'Release', 'net10.0', `${name}.exe`)
  const retoc = path.join(root, 'retoc', 'retoc.exe')
  const usmap = path.join(root, 'acr.usmap')
  const work = path.join(root, 'work')
  const view = path.join(work, 'vanilla')
  const viewPaks = path.join(view, 'acr', 'Content', 'Paks')
  const hostLegacy = path.join(work, 'host')
  const dbLegacy = path.join(work, 'legacy')
  const specs = path.join(work, 'specs')
  const irRoot = path.join(work, 'ir')
  const dist = path.join(work, 'dist')
  const log = path.join(work, 'ultimo.log')
  const config = (f) => path.join(up, 'config', f)
  const mk = (d) => (fs.mkdirSync(d, { recursive: true }), d)
  const rm = (d) => fs.rmSync(d, { recursive: true, force: true })
  // enlace duro para no copiar gigas; si el origen está en otro disco, se copia
  const link = (from, to) => {
    try {
      fs.linkSync(from, to)
    } catch {
      fs.copyFileSync(from, to)
    }
  }

  /** Por qué no se puede, o undefined si está todo. */
  function missing() {
    if (![tool('acr-ref'), tool('acr-additive'), retoc, usmap].every((f) => fs.existsSync(f))) return 'Faltan las herramientas de AC Rally en RaceLife-acr.'
    if (!fs.existsSync(path.join(game, 'acr', 'Content', 'Paks', 'global.utoc'))) return 'No encuentro Assetto Corsa Rally.'
    return undefined
  }

  const run = (exe, args, step) =>
    new Promise((resolve, reject) => {
      const env = { ...process.env, DOTNET_ROOT: path.join(root, 'dotnet'), ACR_USMAP: usmap, ACR_GAME_DIR: view }
      execFile(exe, args, { cwd: work, env, maxBuffer: 64 * 1024 * 1024, windowsHide: true }, (error, out, err) => {
        fs.appendFileSync(log, `\n> ${path.basename(exe)} ${args.join(' ')}\n${out}${err}`)
        if (!error) return resolve(out)
        const why = `${err}\n${out}`.split('\n').filter((l) => /FAIL|Exception|error/i.test(l)).slice(0, 3).join(' · ')
        reject(new Error(`AC Rally: falló «${step}». ${why || error.message} (detalle en ${log})`))
      })
    })

  // los enlaces no se dejan puestos: ocuparían disco aunque se desinstale el juego
  const dropView = () => {
    try {
      rm(view)
    } catch {
      // se rehace en la siguiente vez
    }
  }

  /** Vista del juego sin mods: enlaces duros a sus contenedores. Se rehace siempre, por si el juego se actualizó. */
  function vanillaView() {
    rm(view)
    mk(viewPaks)
    const from = path.join(game, 'acr', 'Content', 'Paks')
    const stamp = []
    for (const f of fs.readdirSync(from)) {
      const { name, ext } = path.parse(f)
      if (!['.utoc', '.ucas', '.pak', '.sig'].includes(ext) || !VANILLA.test(name)) continue
      link(path.join(from, f), path.join(viewPaks, f))
      if (ext === '.utoc') stamp.push(`${f} ${fs.statSync(path.join(from, f)).size}`)
    }
    // tras una actualización del juego lo extraído ya no vale
    const file = path.join(work, 'juego.txt')
    const now = stamp.sort().join('\n')
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== now) {
      rm(hostLegacy)
      rm(dbLegacy)
      fs.writeFileSync(file, now)
    }
  }

  const extract = (from, to, filter) => run(retoc, ['to-legacy', '--version', 'UE5_6', '--no-shaders', '--filter', filter, from, to], 'leer el juego')

  async function extractGame() {
    const content = (p) => path.join(hostLegacy, 'acr', 'Content', ...p.split('/'))
    const host = [
      [`Environments/${HOST}/DataAssets/DA_${HOST}BakedData.uexp`, `DA_${HOST}BakedData`],
      [`Levels/${HOST}/_Generated_/22VG0QIP9ATUQI633K86KWPFP.uexp`, '22VG0QIP9ATUQI633K86KWPFP'],
      ['Data/Database/Main/TrackSelection/DT_TracksVariants.uexp', 'DT_TracksVariants'],
      [`${PACE}/DT_PacenoteHafrenSouthForward.uexp`, 'DT_PacenoteHafrenSouthForward'],
      [`Levels/${HOST}.uexp`, `${HOST}.umap`],
      ['Data/Localization/ContentTexts/ST_Track.uexp', 'ST_Track'],
      ['Materials/PhotoMode/Textures/T_Dirt.uexp', 'T_Dirt'],
      ['Effects/Vehicles/Skid/T_SkidDebug_N.uexp', 'T_SkidDebug_N'],
      ['Environments/MonteCarloS2Sisteron/TileableMaterials/MI_SisteronConcrete01.uexp', 'MI_SisteronConcrete01'],
    ]
    for (const [file, filter] of host) if (!fs.existsSync(content(file))) await extract(viewPaks, hostLegacy, filter)
    const surfaces = path.join(hostLegacy, 'DA_PhysMaterialsMappingCommon.json')
    if (!fs.existsSync(surfaces)) await run(tool('acr-ref'), ['export', REGISTRY_ASSET, '--game', view, '--out', surfaces], 'leer los firmes')
    const done = path.join(dbLegacy, 'listo.txt')
    if (!fs.existsSync(done)) {
      for (const f of ['Data/Database/Main/', 'Data/UITextures/Tracks/Tracks/Wales', `Levels/${HOST}`, `DA_${HOST}BakedData`, 'DT_PacenoteHafrenSouthForward']) await extract(viewPaks, dbLegacy, f)
      fs.writeFileSync(done, '')
    }
    return surfaces
  }

  /** Las tablas del menú son enteras: se parte de las que ya traigan otros mods de tramos, para no taparlos. */
  async function menuBase() {
    const base = path.join(work, 'base')
    rm(base)
    for (const sub of ['Database', 'UITextures']) {
      const from = path.join(dbLegacy, 'acr', 'Content', 'Data', sub)
      if (fs.existsSync(from)) fs.cpSync(from, path.join(base, 'acr', 'Content', 'Data', sub), { recursive: true })
    }
    const others = [paks, path.join(game, 'acr', 'Content', 'Paks'), path.join(game, 'acr', 'Content', 'Paks', '~mods')]
      .filter((d) => fs.existsSync(d))
      .flatMap((d) => fs.readdirSync(d).filter((f) => f.endsWith('.utoc') && !f.startsWith('zz_racelife') && !VANILLA.test(path.parse(f).name)).map((f) => ({ mod: path.join(d, path.parse(f).name), order: mountOrder(path.parse(f).name, d === paks) })))
    // cada mod trae las tablas enteras y gana el de más prioridad: aplicándolos de menor a mayor queda lo que ve el juego
    for (const { mod } of others.sort((a, b) => a.order - b.order)) {
      // solo las tablas que el mod trae de verdad: el resto saldrían originales y taparían las de otro mod
      const chunks = await run(retoc, ['list', '--path', `${mod}.utoc`], 'leer otro mod')
      const tables = [...chunks.matchAll(/acr\/Content\/(Data\/Database\/Main\/\S+)\.uasset/g)].map((m) => m[1])
      if (!tables.length) continue
      const one = path.join(work, 'otro-mod')
      const out = path.join(work, 'otro-legacy')
      rm(one)
      rm(out)
      mk(one)
      // con el juego entero al lado: sin él las referencias de la tabla salen rotas
      for (const f of fs.readdirSync(viewPaks)) link(path.join(viewPaks, f), path.join(one, f))
      for (const ext of PARTS) if (fs.existsSync(mod + ext)) link(mod + ext, path.join(one, path.basename(mod) + ext))
      await extract(one, out, 'Data/Database/Main/')
      for (const file of tables.flatMap((t) => ['.uasset', '.uexp', '.ubulk'].map((ext) => path.join('acr', 'Content', t + ext)))) {
        if (fs.existsSync(path.join(out, file))) fs.cpSync(path.join(out, file), path.join(base, file))
      }
      rm(one)
      rm(out)
    }
    return base
  }

  const list = () =>
    fs.existsSync(specs)
      ? fs.readdirSync(specs).filter((f) => f.endsWith('.json')).map((f) => {
          const s = JSON.parse(fs.readFileSync(path.join(specs, f), 'utf8'))
          return { id: s.Id, name: s.Track.Name, km: s.Variants[0].Length }
        })
      : []

  const installed = (name) => PARTS.map((ext) => path.join(paks, name + ext))

  function copyToGame(name) {
    mk(paks)
    for (const ext of PARTS) fs.copyFileSync(path.join(dist, name + ext), path.join(paks, name + ext))
    rm(dist) // cientos de megas por tramo: no se guardan dos veces
  }

  const pack = (from, name) => (mk(dist), run(retoc, ['to-zen', '--version', 'UE5_6', from, path.join(dist, `${name}.utoc`)], 'empaquetar'))

  async function rebuildMenu() {
    if (!list().length) return installed(REGISTRY).forEach(rm)
    const out = path.join(work, 'mod-registry')
    rm(out)
    const base = await menuBase()
    await run(tool('acr-additive'), ['registry', '--legacy', base, '--out', out, '--ir-root', irRoot, specs], 'apuntar el tramo en el menú')
    await pack(out, REGISTRY)
    copyToGame(REGISTRY)
    rm(out)
    rm(base)
  }

  async function build(id, name, stageJson, collision, objects, onStep) {
    if (!ID.test(id) || typeof name !== 'string' || !name.trim() || typeof stageJson !== 'string' || !(collision instanceof Uint8Array) || (objects !== undefined && !(objects instanceof Uint8Array))) throw new Error('Tramo no válido.')
    const why = missing()
    if (why) throw new Error(why)
    const km = Math.round(JSON.parse(stageJson).length_m) / 1000
    mk(work)
    fs.writeFileSync(log, '')
    onStep('Leyendo el juego (la primera vez tarda)…')
    vanillaView()
    const surfaces = await extractGame()

    const ir = mk(path.join(irRoot, id))
    fs.writeFileSync(path.join(ir, 'stage.json'), stageJson)
    fs.writeFileSync(path.join(ir, 'collision.glb'), collision)
    rm(path.join(ir, 'render'))
    if (objects) fs.writeFileSync(path.join(mk(path.join(ir, 'render')), 'objects.glb'), objects)
    const visuals = path.join(work, 'visuals.toml')
    fs.writeFileSync(visuals, visualsToml(fs.readFileSync(config('visuals.toml'), 'utf8'), !stageJson.includes('TSD+'), !!objects))
    // nuestros firmes son GD0+ o TSD+: con la lista de origen, el arcén cercano acababa contando como carretera
    const objectsToml = path.join(work, 'objects.toml')
    fs.writeFileSync(objectsToml, fs.readFileSync(config('object-collision.toml'), 'utf8').replace(/^surfaces = .*$/m, 'surfaces = ["GD0+", "TSD+"]'))

    const mod = path.join(work, 'mod-build')
    const overlay = path.join(work, 'overlay')
    const outMod = path.join(work, 'mod-stage')
    for (const d of [mod, overlay, outMod]) rm(d)

    onStep('Construyendo el tramo para AC Rally…')
    await run(tool('acr-ref'), [
      'stage-build', '--ir', ir, '--legacy', hostLegacy, '--out', mod, '--report', path.join(work, `${id}.informe.json`),
      '--surface-registry', surfaces, '--additive', '1', '--package-root', `/Game/AcrXs/Stages/${id}`,
      '--pacenote-map', config('pacenote-map.toml'), '--respawn', 'relay',
      '--scenery', config('scenery.toml'), '--scenery-actor-hidden', '1',
      '--visuals', visuals, '--visuals-host', 'start', '--visuals-retarget', '1', '--visuals-textured', '1',
      '--sky', config('sky.toml'), '--sky-section', 'spain', '--bounds', '1',
      ...(objects ? ['--objects', objectsToml] : []),
    ], 'construir el tramo')

    for (const sub of [`Levels/${HOST}`, `Environments/${HOST}/DataAssets`, PACE]) {
      const from = path.join(dbLegacy, 'acr', 'Content', ...sub.split('/'))
      if (fs.existsSync(from)) fs.cpSync(from, path.join(overlay, 'acr', 'Content', ...sub.split('/')), { recursive: true })
    }
    // el .umap del anfitrión va suelto en Levels, fuera de su carpeta
    for (const ext of ['.umap', '.uexp']) {
      const from = path.join(dbLegacy, 'acr', 'Content', 'Levels', HOST + ext)
      if (fs.existsSync(from)) fs.cpSync(from, path.join(overlay, 'acr', 'Content', 'Levels', HOST + ext))
    }
    fs.cpSync(mod, overlay, { recursive: true })

    const spec = stageSpec(id, name.trim(), km)
    const map = (flag, pairs) => Object.entries(pairs).flatMap(([a, b]) => [flag, `${a}=${b}`])
    await run(tool('acr-additive'), ['relocate', '--legacy', overlay, '--out', outMod, ...map('--map', spec.Clone.Packages), ...map('--object', spec.Clone.Objects)], 'separar el tramo')
    await run(tool('acr-additive'), ['menu-assets', '--ir', ir, '--id', id, '--legacy', dbLegacy, '--out', outMod], 'dibujar el mapa del menú')

    onStep('Instalando en AC Rally…')
    await pack(outMod, container(id))
    copyToGame(container(id))
    mk(specs)
    const file = path.join(specs, `${id.toLowerCase()}.json`)
    fs.writeFileSync(file, JSON.stringify(spec, null, 2))
    try {
      await rebuildMenu()
    } catch (e) {
      // sin menú el contenedor no sirve: se deja todo como estaba
      rm(file)
      installed(container(id)).forEach(rm)
      throw e
    }
    for (const d of [mod, overlay, outMod]) rm(d)
    return paks
  }

  async function install(id, name, stageJson, collision, objects, onStep = (_step) => {}) {
    try {
      return await build(id, name, stageJson, collision, objects, onStep)
    } catch (e) {
      throw busy(e)
    } finally {
      dropView()
    }
  }

  async function remove(id) {
    if (!ID.test(id)) throw new Error('Tramo no válido.')
    const file = path.join(specs, `${id.toLowerCase()}.json`)
    if (!fs.existsSync(file)) return
    try {
      installed(container(id)).forEach(rm)
      rm(file)
      rm(path.join(irRoot, id))
      if (list().length) {
        const why = missing()
        if (why) throw new Error(why)
        vanillaView()
        await extractGame()
      }
      await rebuildMenu()
    } catch (e) {
      throw busy(e)
    } finally {
      dropView()
    }
  }

  return { missing, install, list, remove }
}

module.exports = { createAcr, stageSpec, visualsToml, mountOrder }
