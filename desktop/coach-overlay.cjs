// Piezas del coach encima del juego: una ventana transparente a pantalla completa que no roba el foco ni los clics.
const WIDGETS = ['delta', 'gear', 'sectors', 'pedals', 'tip', 'countdown', 'steering', 'speed', 'dash', 'map', 'history', 'fuel', 'grade', 'tyres']

const num = (v, min, max) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : 0)
/** Lo que manda la página se reduce a números acotados y textos cortos. */
function clean(d) {
  if (!d || !Array.isArray(d.show)) return null
  const show = d.show.filter((w) => WIDGETS.includes(w))
  if (!show.length) return null
  return {
    show,
    color: /^#[0-9a-f]{6}$/i.test(d.color) ? d.color : '#c6f22e',
    opacity: num(d.opacity, 0.2, 1),
    deltaMs: num(d.deltaMs, -600000, 600000),
    gear: num(d.gear, -1, 20),
    refGear: num(d.refGear, -1, 20),
    sectors: (Array.isArray(d.sectors) ? d.sectors : []).slice(0, 3).map((v) => (Number.isFinite(v) ? num(v, -600000, 600000) : null)),
    trace: (Array.isArray(d.trace) ? d.trace : []).slice(-120).map((p) => [num(p?.[0], 0, 1), num(p?.[1], 0, 1)]),
    kmh: num(d.kmh, 0, 999),
    steer: num(d.steer, -20, 20),
    tyres: (Array.isArray(d.tyres) ? d.tyres : []).slice(0, 4).map((v) => num(v, -50, 400)),
    brakeIn: num(d.brakeIn, -1, 100000),
    speeds: (Array.isArray(d.speeds) ? d.speeds : []).slice(-120).map((p) => [num(p?.[0], 0, 999), num(p?.[1], 0, 999)]),
    history: (Array.isArray(d.history) ? d.history : []).slice(-8).map((v) => num(v, 0, 36000000)),
    outline: (Array.isArray(d.outline) ? d.outline : []).slice(0, 200).map((p) => [num(p?.[0], 0, 1), num(p?.[1], 0, 1)]),
    pos: [num(d.pos?.[0], 0, 1), num(d.pos?.[1], 0, 1)],
    fuel: num(d.fuel, -1, 2000),
    fuelLaps: num(d.fuelLaps, -1, 9999),
    grades: (Array.isArray(d.grades) ? d.grades : []).slice(0, 30).map((p) => [num(p?.[0], 0, 999), num(p?.[1], -600000, 600000)]),
    next: String(d.next ?? '').slice(0, 80),
    tip: String(d.tip ?? '').slice(0, 200),
  }
}

const PAGE = `<!doctype html><meta charset="utf-8"><style>
html,body{margin:0;height:100%;background:transparent;overflow:hidden;font:600 13px/1.35 'Segoe UI',sans-serif;color:#fff;user-select:none;font-variant-numeric:tabular-nums}
.w{position:fixed;display:none;box-sizing:border-box;background:rgba(10,10,14,.8);border:1px solid rgba(255,255,255,.1);border-radius:10px;padding:10px 12px}
#delta{left:14px;top:40%;width:230px}#gear{left:14px;top:calc(40% + 92px);width:230px}#sectors{left:14px;top:calc(40% + 184px);width:230px}
#tip{right:14px;top:28%;width:270px}#pedals{left:50%;bottom:4%;width:380px;transform:translateX(-50%)}
.k{font-size:10px;color:#9aa0a6}.v{font-size:30px;line-height:1.1}
.bar{position:relative;height:8px;margin-top:6px;background:rgba(255,255,255,.1);border-radius:4px;overflow:hidden}
.bar i{position:absolute;top:0;bottom:0}
.row{display:flex;justify-content:space-between;margin-top:4px}
.g{color:#37d67a}.r{color:#ff5c5c}
svg{display:block;width:100%;height:70px}
#countdown{left:50%;top:9%;width:240px;transform:translateX(-50%);text-align:center}
#dash{right:14px;top:52%;width:200px}#history{right:14px;top:68%;width:200px}
#map{right:14px;top:4%;width:220px}#map svg{height:200px}
#speed{left:14px;bottom:4%;width:300px}#steering{left:calc(50% + 205px);bottom:4%;width:120px}
#fuel{right:14px;top:84%;width:200px}#tyres{left:14px;top:25%;width:150px}#tyres .q{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:6px}#tyres b{text-align:center;font-size:20px;padding:8px 0;border-radius:8px;background:rgba(255,255,255,.08)}#grade{left:14px;top:5%;width:190px}
#steering .wheel{width:84px;height:84px;margin:8px auto 2px;border-radius:50%;border:8px solid rgba(255,255,255,.18);border-top-color:var(--c,#c6f22e)}
</style><body>
<div class="w" id="delta"><div class="k">Diferencia</div><div class="v"></div><div class="bar"><i></i></div></div>
<div class="w" id="gear"><div class="k">Marcha</div><div class="row"><span class="v"></span><span class="ref"></span></div></div>
<div class="w" id="sectors"><div class="k">Sectores</div><div class="row"><span>S1</span><b></b></div><div class="row"><span>S2</span><b></b></div><div class="row"><span>S3</span><b></b></div></div>
<div class="w" id="pedals"><div class="k">Acelerador y freno</div><svg viewBox="0 0 119 100" preserveAspectRatio="none"><polyline fill="none" stroke="#37d67a" stroke-width="2" vector-effect="non-scaling-stroke"/><polyline fill="none" stroke="#ff5c5c" stroke-width="2" vector-effect="non-scaling-stroke"/></svg></div>
<div class="w" id="tip"><div class="k"></div><div style="font-size:15px;margin-top:4px"></div></div>
<div class="w" id="countdown"><div class="k">Frenada</div><div class="v"></div><div class="bar"><i style="left:0;background:#ff5c5c"></i></div></div>
<div class="w" id="dash"><div class="k">km/h</div><div class="row"><span class="v"></span><span class="v gearnow"></span></div></div>
<div class="w" id="history"><div class="k">Vueltas</div><div class="list"></div></div>
<div class="w" id="map"><div class="k">Circuito</div><svg viewBox="-.05 -.05 1.1 1.1"><polyline fill="none" stroke="rgba(255,255,255,.55)" stroke-width="2" vector-effect="non-scaling-stroke"/><circle r=".035" style="fill:var(--c,#c6f22e)"/></svg></div>
<div class="w" id="speed"><div class="k">Velocidad: tú y la referencia</div><svg viewBox="0 0 119 100" preserveAspectRatio="none"><polyline fill="none" style="stroke:var(--c,#c6f22e)" stroke-width="2" vector-effect="non-scaling-stroke"/><polyline fill="none" stroke="rgba(255,255,255,.45)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg></div>
<div class="w" id="steering"><div class="k">Volante</div><div class="wheel"></div></div>
<div class="w" id="fuel"><div class="k">Combustible</div><div class="row"><span class="v"></span><span class="ref"></span></div></div>
<div class="w" id="tyres"><div class="k">Neumáticos °C</div><div class="q"><b></b><b></b><b></b><b></b></div></div>
<div class="w" id="grade"><div class="k">Nota por curva</div><div class="list"></div></div>
<script>
const lap=(ms)=>Math.floor(ms/60000)+':'+(ms%60000/1000).toFixed(3).padStart(6,'0')
const $=(s)=>document.querySelector(s)
const secs=(ms)=>(ms>0?'+':ms<0?'\\u2212':'')+(Math.abs(ms)/1000).toFixed(2)
const tone=(ms)=>ms>0?'r':'g'
window.paint=(d)=>{
  document.documentElement.style.setProperty('--c',d.color)
  for(const w of document.querySelectorAll('.w')){w.style.display=d.show.includes(w.id)?'block':'none';w.style.opacity=d.opacity}
  const v=$('#delta .v');v.textContent=secs(d.deltaMs);v.className='v '+tone(d.deltaMs)
  const i=$('#delta i'),p=Math.min(50,Math.abs(d.deltaMs)/40);i.style.width=p+'%';i.style.left=(d.deltaMs>0?50:50-p)+'%';i.style.background=d.deltaMs>0?'#ff5c5c':'#37d67a'
  $('#gear .v').textContent=d.gear;$('#gear .ref').textContent='Referencia: '+d.refGear
  document.querySelectorAll('#sectors b').forEach((b,n)=>{const s=d.sectors[n];b.textContent=s==null?'':secs(s);b.className=s==null?'':tone(s)})
  const l=document.querySelectorAll('#pedals polyline')
  for(const k of [0,1]) l[k].setAttribute('points',d.trace.map((q,x)=>x+','+(98-q[k]*96)).join(' '))
  $('#countdown .v').textContent=d.brakeIn<0?'':d.brakeIn<1?'FRENA':Math.round(d.brakeIn)+' m'
  $('#countdown i').style.width=(d.brakeIn<0?0:Math.max(0,100-d.brakeIn/3))+'%'
  $('#dash .v').textContent=Math.round(d.kmh);$('#dash .gearnow').textContent=d.gear
  $('#history .list').replaceChildren(...d.history.map((ms)=>{const r=document.createElement('div');r.className='row';r.textContent=lap(ms);if(ms===Math.min(...d.history))r.classList.add('g');return r}))
  if(d.outline.length)$('#map polyline').setAttribute('points',d.outline.map((q)=>q.join(',')).join(' '))
  $('#map circle').setAttribute('cx',d.pos[0]);$('#map circle').setAttribute('cy',d.pos[1])
  const top=Math.max(60,...d.speeds.flat())
  document.querySelectorAll('#speed polyline').forEach((p,k)=>p.setAttribute('points',d.speeds.map((q,x)=>x+','+(98-q[k]/top*96)).join(' ')))
  $('#steering .wheel').style.transform='rotate('+(d.steer*(Math.abs(d.steer)<=1.5?180:1))+'deg)'
  $('#fuel .v').textContent=d.fuel<0?'--':d.fuel.toFixed(1)+' L'
  $('#fuel .ref').textContent=d.fuelLaps<0?'':d.fuelLaps.toFixed(1)+' vueltas'
  $('#grade .list').replaceChildren(...[...d.grades].sort((a,b)=>b[1]-a[1]).slice(0,6).map(([n,ms])=>{const r=document.createElement('div');r.className='row';const a=document.createElement('span');a.textContent='Curva '+n;const b=document.createElement('b');b.textContent=secs(ms);b.className=tone(ms);r.append(a,b);return r}))
  document.querySelectorAll('#tyres b').forEach((b,n)=>{b.textContent=d.tyres.length===4&&d.tyres[n]>5?Math.round(d.tyres[n]):'--'})
  $('#tip .k').textContent=d.next;$('#tip div:last-child').textContent=d.tip
}
</script>`

function startCoachOverlay({ BrowserWindow, screen, ipcMain }) {
  let win
  let ready = false
  let data = null
  const paint = () => {
    if (win && !win.isDestroyed() && ready && data) win.webContents.executeJavaScript(`paint(${JSON.stringify(data)})`).catch(() => undefined)
  }
  const destroy = () => {
    if (win && !win.isDestroyed()) win.destroy()
    win = undefined
    ready = false
  }
  ipcMain.on('coach:overlay', (_e, raw) => {
    data = clean(raw)
    if (!data) return destroy()
    if (!win || win.isDestroyed()) {
      ready = false
      win = new BrowserWindow({ ...screen.getPrimaryDisplay().bounds, show: false, frame: false, transparent: true, resizable: false, focusable: false, skipTaskbar: true, hasShadow: false, webPreferences: { sandbox: true } })
      win.setIgnoreMouseEvents(true)
      win.setAlwaysOnTop(true, 'screen-saver')
      win.webContents.once('did-finish-load', () => {
        ready = true
        paint()
        win.showInactive()
      })
      win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(PAGE)}`)
    }
    paint()
  })
  return { stop: destroy }
}

module.exports = { startCoachOverlay, clean, PAGE }

if (require.main === module) {
  const assert = require('node:assert')
  assert.equal(clean(null), null)
  assert.equal(clean({ show: ['nada'] }), null)
  const c = clean({ show: ['delta', 'x'], opacity: 9, deltaMs: NaN, trace: [[2, -1]], tip: 'a'.repeat(999) })
  assert.deepEqual(c.show, ['delta'])
  assert.equal(c.opacity, 1)
  assert.equal(c.color, '#c6f22e')
  assert.equal(clean({ show: ['delta'], color: '#ff0000' }).color, '#ff0000')
  assert.equal(c.deltaMs, 0)
  assert.deepEqual(c.trace, [[1, 0]])
  assert.equal(c.tip.length, 200)
  console.log('coach-overlay ok')
}
