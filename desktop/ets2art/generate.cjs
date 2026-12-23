// Saca los camiones, remolques, cargas y logotipos de la copia de ETS2 de este PC. Nada del juego viaja con RaceLife.
// uso: node generate.cjs <carpeta del juego> <carpeta de salida> <extractor.exe>
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { pmg, pmd, dds, trim, png } = require('./formats.cjs')

const ARCHIVES = ['base_vehicle', 'base_share', 'base', 'def']
// remolques genéricos: [chasis propio del juego, carrocería]
const TRAILERS = {
  lona: ['box', 'curtain_136'], frigo: ['box', 'reefer_136'], cisterna: ['fueltank', 'tank_ch_3'], plataforma: ['flatbed', 'flatbed'],
  contenedor: ['flatbed', 'flatbed_container'], madera: ['log', 'wood_136'], volquete: ['dumper', 'al_9'], gondola: ['lowbed', 'short'],
}
// remolques de empresa (con rotulación): [tipo, modelo, variante, carpeta de sus rótulos]
const COMPANY = {
  lona: ['box', 'scs_box/curtain_sider/ch_3', 'default', 'scs_box/curtain_sider'], frigo: ['box', 'scs_box/dry_van_reefer/ch_3', 'reefer', 'scs_box/reefer'],
  cisterna: ['fueltank', 'scs_fueltank/ch_3', 'default', 'scs_fueltank'], volquete: ['dumper', 'scs_dumper/ch_3', 'default', 'scs_dumper'],
}
const WHEELS = /fallback\[\]\s*:\s*"(r_tire|r_disc|r_hub|r_nuts)\|([^"]+)"/g

const field = (txt, k) => txt.match(new RegExp('^\\s*' + k + '\\s*:\\s*"?([^"\\r\\n]+)', 'm'))?.[1].trim()

function generate(game, out, extractor, progress = (_what, _pct) => {}) {
  if (!ARCHIVES.every((a) => fs.existsSync(path.join(game, a + '.scs')))) throw new Error('No encuentro los archivos de Euro Truck Simulator 2 en ' + game)
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'racelife-ets2-'))
  const M = work + '/m3d', D = work + '/def', UI = work + '/ui'
  const run = (archive, paths, dest) => {
    // el extractor devuelve error si alguna ruta no está en ese archivo: es normal, se busca en el siguiente
    try { execFileSync(extractor, [path.join(game, archive + '.scs'), '-p=' + paths.join(','), '-d', dest, '-q'], { stdio: 'ignore', windowsHide: true }) } catch (e) { if (e.code === 'ENOENT') throw e }
  }
  const missing = new Set() // lo que no está en ningún archivo no se vuelve a buscar
  const extract = (paths) => {
    let need = [...new Set(paths)].filter((p) => !missing.has(p) && !fs.existsSync(M + p))
    for (const a of ARCHIVES) {
      // cada llamada vuelve a abrir el archivo del juego: cuantas menos, mejor (200 rutas caben en la línea de órdenes)
      for (let i = 0; i < need.length; i += 200) run(a, need.slice(i, i + 200), M)
      need = need.filter((p) => !fs.existsSync(M + p))
      if (!need.length) break
    }
    for (const p of need) missing.add(p)
  }
  const read = (p) => fs.readFileSync(D + p, 'utf8')
  const sii = (d) => (fs.existsSync(D + d) ? fs.readdirSync(D + d).filter((n) => n.endsWith('.sii')).sort() : [])
  const dirs = (d) => (fs.existsSync(d) ? fs.readdirSync(d) : [])
  const withDefaults = (list) => { for (let n = 0; n < list.length; n++) for (const m of read(list[n]).matchAll(/^\s*defaults\[\]\s*:\s*"([^"]+)"/gm)) if (!list.includes(m[1]) && fs.existsSync(D + m[1])) list.push(m[1]); return list }

  try {
    progress('Leyendo las definiciones del juego', 0)
    run('def', ['/def/vehicle'], D)
    // solo las carpetas que se usan: pedir /material/ui entero tarda diez veces más
    run('base_vehicle', ['/material/ui/accessory'], UI + '/base_vehicle')
    run('base', ['/material/ui/company/small'], UI + '/base')
    for (const d of ['camiones', 'remolques', 'empresas', '_3d/s', '_3d/t', '_3d/e']) fs.mkdirSync(path.join(out, d), { recursive: true })

    // imágenes del menú: qué camiones hay, remolques y logotipos de empresa
    const ACC = UI + '/base_vehicle/material/ui/accessory/'
    const index = { camiones: [], empresas: [] }
    const icon = (dir) => sii(dir).some((f) => { const m = read(dir + '/' + f).match(/icon:\s*"([^"]+)"/); return m && fs.existsSync(ACC + m[1] + '.dds') })
    for (const id of dirs(D + '/def/vehicle/truck')) {
      const t = '/def/vehicle/truck/' + id
      if (icon(t + '/cabin') && icon(t + '/chassis')) index.camiones.push(id)
    }
    if (!index.camiones.length) throw new Error('No se ha podido leer ningún camión del juego')
    const convert = (from, to, fit = (img) => img) => { try { fs.writeFileSync(to, png(fit(dds(fs.readFileSync(from))))); return true } catch { return false } }
    for (const f of dirs(ACC + 'trailer_types').filter((f) => f.endsWith('.dds'))) convert(ACC + 'trailer_types/' + f, path.join(out, 'remolques', f.replace('.dds', '.png')))
    const C = UI + '/base/material/ui/company/small/'
    for (const f of dirs(C).filter((f) => f.endsWith('.dds'))) if (convert(C + f, path.join(out, 'empresas', f.replace('.dds', '.png')), trim)) index.empresas.push(f.replace('.dds', ''))

    // monta un vehículo: defs → modelos → materiales → texturas
    const itemsOf = (list) => list.flatMap((p) => {
      if (!fs.existsSync(D + p) || /\/(interior|paint_job|head_light)\//.test(p) || /steering_w/.test(p)) return []
      const t = read(p)
      const model = field(t, 'exterior_model') || field(t, 'model') || field(t, 'detail_model')
      if (!model || !model.endsWith('.pmd')) return []
      const item = { def: p, model, variant: field(t, 'variant') || 'default', look: field(t, 'look') || 'default' }
      const win = field(t, 'windows_model') // ventanillas: van aparte porque en el juego se bajan
      return win ? [item, { def: '/window/' + p.split('/').pop(), model: win, variant: 'default', look: 'default' }] : [item]
    })
    const readMat = (m) => {
      const t = fs.readFileSync(M + m, 'utf8')
      const color = t.match(/diffuse\s*:\s*\{([^}]+)\}/)?.[1].split(',').map(Number)
      let src = t.match(/texture\s*:\s*"texture_base"\s*\{[^}]*source\s*:\s*"([^"]+)"/)?.[1]
      if (src && !src.startsWith('/')) src = path.posix.join(path.posix.dirname(m), src)
      return { effect: t.match(/effect\s*:\s*"([^"]+)"/)?.[1] || '', color, tobj: src }
    }
    const assemble = (id, items, { trailer = false, loose = false, company = false } = {}) => {
      extract(items.flatMap((i) => [i.model, i.model.replace(/pmd$/, 'pmg')]))
      const ok = []
      for (const i of items) { try { ok.push({ ...i, g: pmg(M + i.model.replace(/pmd$/, 'pmg')), d: pmd(M + i.model) }) } catch { /* modelo que no está o de otra versión */ } }
      const host = loose ? [] : ok.filter((i) => /\/(cabin|chassis)\//.test(i.def))
      // solo los puntos de anclaje de las piezas visibles en esta variante (los modelos antiguos traen los de todos los chasis)
      const locs = host.flatMap((h) => {
        const vi = Math.max(0, h.d.variants.indexOf(h.variant))
        return h.g.parts.flatMap((p, pi) => (h.d.visible[vi]?.[pi] === false ? [] : h.g.locs.slice(p.firstLoc, p.firstLoc + p.locs)))
      })
      const wheelAt = (axle) => [0, 1].map((side) => {
        const c = locs.filter((l) => new RegExp('^wheel_' + axle + '_' + side + '(_\\d+)?$').test(l.name))
        return c.find((l) => l.name.endsWith('_' + side + '_0')) || c.find((l) => l.name === 'wheel_' + axle + '_' + side) || c[0]
      }).filter(Boolean)
      // algunos accesorios cuelgan de otro accesorio (el retrovisor, de la puerta); los que no tienen dónde ir no se pintan
      const addonLocs = loose ? [] : ok.filter((i) => !host.includes(i)).flatMap((i) => {
        const own = locs.find((l) => l.name === i.def.match(/\/accessory\/([^/]+)\//)?.[1])
        return i.g.locs.map((l) => (own ? { ...l, pos: l.pos.map((c, k) => c + own.pos[k]) } : l))
      })
      const matPaths = [], meshes = []
      for (const i of ok) {
        let at = [null]
        const slot = i.def.match(/\/accessory\/([^/]+)\//)?.[1], wheel = i.def.match(/\/([fr])_(tire|disc|hub|nuts)\//)?.[1]
        if (wheel) at = trailer ? locs.filter((l) => /^wheel_[rf]_/.test(l.name)).map((l) => ({ ...l, scale: l.pos[1] / .51 < .9 ? l.pos[1] / .51 : 1 })) : wheelAt(wheel)
        else if (trailer && i.def.includes('/body/')) at = [locs.find((l) => l.name === 'body') || null]
        else if (slot) {
          const near = new RegExp('^' + slot + '_(0|s|r)$')
          const l = locs.find((l) => l.name === slot) || addonLocs.find((l) => l.name === slot) || locs.find((l) => near.test(l.name))
          at = l ? [l] : []
        }
        const li = Math.max(0, i.d.looks.indexOf(i.look)), vi = Math.max(0, i.d.variants.indexOf(i.variant))
        i.g.parts.forEach((part, pi) => {
          if (i.d.visible[vi]?.[pi] === false) return
          for (const pc of i.g.pieces.slice(part.first, part.first + part.pieces)) {
            const mat = i.d.materials[li][pc.material]
            matPaths.push(mat)
            for (const l of at) {
              let { pos, nor } = pc
              if (l) {
                const [w, x, y, z] = l.rot
                const rot = (a) => { const o = []; for (let k = 0; k < a.length; k += 3) { const [p, q, r] = [a[k], a[k + 1], a[k + 2]]; const tx = 2 * (y * r - z * q), ty = 2 * (z * p - x * r), tz = 2 * (x * q - y * p); o.push(p + w * tx + y * tz - z * ty, q + w * ty + z * tx - x * tz, r + w * tz + x * ty - y * tx) } return o }
                pos = rot(pos).map((c, k) => c * (l.scale || 1) + l.pos[k % 3]); nor = rot(nor)
              }
              meshes.push({ mat, pos, nor, uv: pc.uv, ...(company && { uv2: pc.uv2 }), idx: pc.idx, from: i.def.split('/').slice(-2).join('/') })
            }
          }
        })
      }
      if (!meshes.length) return false
      extract(matPaths.filter((m) => m.startsWith('/')))
      const mats = {}
      for (const m of new Set(matPaths)) {
        if (!fs.existsSync(M + m)) continue
        mats[m] = readMat(m)
      }
      extract(Object.values(mats).flatMap((m) => (m.tobj ? [m.tobj] : [])))
      for (const m of Object.values(mats)) if (m.tobj && fs.existsSync(M + m.tobj)) m.dds = ddsOf(m.tobj)
      extract(Object.values(mats).flatMap((m) => (m.dds ? [m.dds] : [])))
      for (const m of Object.values(mats)) if (m.dds && fs.existsSync(M + m.dds)) { m.file = 't/' + m.dds.slice(1).replace(/\//g, '__'); fs.copyFileSync(M + m.dds, path.join(out, '_3d', m.file)) }
      const hook = locs.find((l) => /^hook/.test(l.name))?.pos
      fs.writeFileSync(path.join(out, '_3d/s', id + '.json'), JSON.stringify({ hook, mats, meshes }, (k, x) => (typeof x === 'number' ? Math.round(x * 1e4) / 1e4 : x)))
      return true
    }
    const ddsOf = (tobj) => fs.readFileSync(M + tobj).toString('latin1').match(/\/[\w/.\- ]+\.dds/)?.[0] || tobj.replace(/tobj$/, 'dds')

    // camiones de serie
    const stock = (id) => {
      const base = '/def/vehicle/truck/' + id
      const chs = sii(base + '/chassis').find((n) => /^4x2/.test(n)) || sii(base + '/chassis')[0]
      const cabs = sii(base + '/cabin').filter((n) => !/8x4/.test(n)), cab = cabs.find((n) => /^highline/.test(n)) || cabs[Math.floor(cabs.length / 2)]
      if (!chs || !cab) return []
      let list = [base + '/chassis/' + chs, base + '/cabin/' + cab]
      for (const p of [...list]) for (const m of read(p).matchAll(/defaults\[\]\s*:\s*"([^"]+)"/g)) list.push(m[1])
      // una sola cabina: el chasis trae otra por defecto y se montaban las dos, una dentro de la otra
      list = list.filter((p) => !p.includes('/cabin/') || p === base + '/cabin/' + cab)
      const have = new Set(list.map((p) => p.match(/accessory\/([^/]+)\//)?.[1]))
      const axle = chs.match(/^\d+x\d+/)?.[0]
      for (const slot of dirs(D + base + '/accessory')) {
        if (have.has(slot) || !/^(f_bumper|mirror|f_grill|sideskirt|r_fender|doorhndl|sunshld|f_mask|f_logo|f_intake|r_bumper|r_mudflap|f_fender|s_mirror|exhaust|doorstep|f_light|f_inlay|air_tank|cabin_glass)/.test(slot)) continue
        const opts = sii(base + '/accessory/' + slot)
        const pick = opts.find((n) => /^(stock|standard|plastic|basic|shape1|default)/.test(n)) || opts.find((n) => axle && n.startsWith(axle)) || opts[0]
        if (pick) list.push(base + '/accessory/' + slot + '/' + pick)
      }
      list.push('/def/vehicle/f_tire/1.sii', '/def/vehicle/r_tire/1.sii', '/def/vehicle/f_disc/front_disc_02_matt_gray.sii', '/def/vehicle/r_disc/rear_disc_01_matt_gray.sii')
      list = [...new Set(list)]
      // las Scania nuevas vienen de serie con todo en plástico negro y se ven mal: se les ponen las piezas pintadas
      if (/^scania\.(r|s)_2016$/.test(id)) {
        const acc = base + '/accessory/'
        list = list.map((p) => {
          const q = p.replace(/_blk\.sii$/, '_p.sii').replace(/_bl\.sii$/, '_p.sii')
          return q !== p && fs.existsSync(D + q) ? q : p
        }).filter((p) => !/\/accessory\/(f_bumper|mirror|s_mirror|f_mirror|f_logo|doorhndl|s_panel|f_wnd_frame)\//.test(p))
        for (const a of ['s_panel/stock', 'f_wnd_frame/stock', 'f_bumper/mid_p', 'mirror/painted', 's_mirror/painted', 'f_mirror/painted', 'f_logo/standard', 'doorhndl/stock_p']) list.push(acc + a + '.sii')
      }
      // defensas tubulares fuera: el camión de calle no las lleva
      return list.filter((p) => !/\/accessory\/(b_grill|f_grill|hl_guard|mir_guard)\//.test(p))
    }
    const wheelsOf = (type) => {
      const base = '/def/vehicle/trailer_owned/scs.' + type
      if (!fs.existsSync(D + base + '/data.sii')) return []
      return [...read(base + '/data.sii').matchAll(WHEELS)].flatMap((m) => [base + '/accessory/' + m[1] + '/' + m[2], '/def/vehicle/trailer_wheel/' + m[1] + '/' + m[2], '/def/vehicle/' + m[1] + '/' + m[2]].find((p) => fs.existsSync(D + p)) ?? [])
    }
    // el maderero y la góndola no traen ruedas propias: se les ponen las de la plataforma
    const addWheels = (list, type) => {
      for (const p of wheelsOf(type)) if (!list.includes(p)) list.push(p)
      if (!list.some((p) => /r_tire/.test(p))) list.push(...wheelsOf('flatbed'))
      return list
    }

    // todo lo que hay que montar, para pedirle al juego los archivos de una vez
    const attempt = (fn) => { try { return fn() } catch (e) { if (e.code === 'ENOENT' && e.path === extractor) throw e; return false } }
    const jobs = []
    for (const id of index.camiones) attempt(() => jobs.push({ what: 'Camiones', id, items: itemsOf(stock(id)) }))
    for (const [kind, [type, body]] of Object.entries(TRAILERS)) {
      const base = '/def/vehicle/trailer_owned/scs.' + type
      attempt(() => jobs.push({ what: 'Remolques', id: 'trailer.' + kind, items: itemsOf(addWheels(withDefaults([base + '/chassis/ch_3.sii', base + '/body/' + body + '.sii']), type)), opts: { trailer: true } }))
    }
    for (const [kind, [type, model, variant]] of Object.entries(COMPANY)) {
      attempt(() => jobs.push({ what: 'Remolques de empresa', id: 'trailer.' + kind + '.c', opts: { trailer: true, company: true }, items: [
        { def: '/def/vehicle/_empresa/' + kind + '/chassis/x.sii', model: '/vehicle/trailer_eu/' + model + '.pmd', variant, look: 'default' },
        ...itemsOf(addWheels([], type)),
      ] }))
    }
    // cargas con modelo propio
    const cargo = {}
    const cargoDir = D + '/def/vehicle/cargo/'
    for (const t of dirs(cargoDir)) {
      if (t === 'logs') { cargo[t] = { kind: 'madera' }; continue }
      const files = sii('/def/vehicle/cargo/' + t).map((f) => [f, read('/def/vehicle/cargo/' + t + '/' + f)])
      const txt = files.map(([, s]) => s).join('\n')
      if (/car_trans_|van_trans_|truck_trans_1\//.test(txt)) continue // portacoches
      for (const [f, s] of files) {
        const all = [...s.matchAll(/^\s*(?:model|lods\[\])\s*:\s*"([^"]+\.pmd)"/gm)].map((m) => m[1])
        if (!all.length) continue
        const model = all.find((m) => /_40\.pmd$|cargo_40_lod0/.test(m)) || all[0]
        const kind = /container_(generic|adr)/.test(txt) ? 'contenedor' : /\/vehicle\/(machine|truck|railcar)\/|transformer|wind_plant|container_large|emptytank/.test(txt) ? 'gondola' : 'plataforma'
        jobs.push({ what: 'Cargas', id: 'cargo.' + t, opts: { trailer: true, loose: true }, items: [{ def: '/cargo/' + f, model, variant: field(s, 'variant') || 'default', look: field(s, 'look') || 'default' }], done: () => { cargo[t] = { kind } } })
        break
      }
    }

    // rótulos de los remolques de empresa
    const masks = Object.entries(COMPANY).flatMap(([kind, [, , , folder]]) => {
      const dir = D + '/def/vehicle/trailer/' + folder + '/company_paint_job/'
      return dirs(dir).flatMap((f) => { const m = fs.readFileSync(dir + f, 'utf8').match(/paint_job_mask:\s*"([^"]+\.tobj)"/); return m ? [[kind, f.replace(/\.sii$/, ''), m[1]]] : [] })
    })

    progress('Sacando los modelos del juego', 5)
    const items = jobs.flatMap((j) => j.items)
    extract([...items.flatMap((i) => [i.model, i.model.replace(/pmd$/, 'pmg')]), ...masks.map(([, , t]) => t)])
    progress('Sacando los materiales', 20)
    const used = items.flatMap((i) => attempt(() => { const d = pmd(M + i.model); return d.materials[Math.max(0, d.looks.indexOf(i.look))] }) || []).filter((m) => m.startsWith('/'))
    extract(used)
    progress('Sacando las texturas', 35)
    const tobjs = [...new Set(used)].flatMap((m) => attempt(() => readMat(m).tobj) || [])
    extract(tobjs)
    extract([...tobjs, ...masks.map(([, , t]) => t)].flatMap((t) => (fs.existsSync(M + t) ? [ddsOf(t)] : [])))

    for (const [n, job] of jobs.entries()) {
      progress(job.what, 45 + Math.round(55 * n / jobs.length))
      if (attempt(() => assemble(job.id, job.items, job.opts))) job.done?.()
    }

    const skins = {}
    for (const [kind, company, t] of masks) {
      attempt(() => {
        const p = ddsOf(t), name = p.slice(1).replace(/\//g, '__')
        fs.copyFileSync(M + p, path.join(out, '_3d/e', name))
        ;(skins[kind] ??= {})[company] = 'e/' + name
      })
    }
    fs.writeFileSync(path.join(out, '_3d/e/index.json'), JSON.stringify(skins))
    fs.writeFileSync(path.join(out, '_3d/s/cargo.json'), JSON.stringify(cargo))
    // el índice va el último: mientras no exista, la app sigue con las fotos
    fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(index))
    progress('Listo', 100)
    return { camiones: index.camiones, cargas: Object.keys(cargo).length, empresas: index.empresas.length }
  } finally {
    fs.rmSync(work, { recursive: true, force: true })
  }
}

module.exports = { generate }

// como proceso aparte de la app (utilityProcess) o desde la consola
if (process.parentPort) {
  process.parentPort.once('message', ({ data }) => {
    try { process.parentPort.postMessage({ result: generate(data.game, data.out, data.extractor, (what, pct) => process.parentPort.postMessage({ what, pct })) }) }
    catch (e) { process.parentPort.postMessage({ error: e.message }) }
  })
} else if (require.main === module) {
  let last = ''
  console.log(generate(process.argv[2], process.argv[3], process.argv[4], (what, pct) => { if (what !== last) console.log(pct + '%', (last = what)) }))
}
