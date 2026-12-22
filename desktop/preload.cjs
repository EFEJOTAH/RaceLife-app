const { contextBridge, ipcRenderer } = require('electron')

// Puente mínimo: la página solo puede escuchar la telemetría de los simuladores, nada más del sistema.
const listen = (channel) => (cb) => {
  const handler = (_e, data) => cb(data)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}
// Sincronización con el iPhone por la red local: dirección y código para emparejar, y el intercambio de copias
contextBridge.exposeInMainWorld('petrolLan', {
  info: () => ipcRenderer.invoke('lan:info'),
  onSync: listen('sync:incoming'),
  reply: (id, bytes) => ipcRenderer.send('sync:reply', id, bytes),
})
// Camiones 3D de ETS2: se generan en este PC a partir de tu copia del juego (la página no manda rutas)
contextBridge.exposeInMainWorld('petrolArt', {
  status: () => ipcRenderer.invoke('art:status'),
  generate: () => ipcRenderer.invoke('art:generate'),
  onProgress: listen('art:progress'),
})
// Búsqueda y descarga de fotos de circuitos por internet
contextBridge.exposeInMainWorld('petrolImages', {
  search: (q) => ipcRenderer.invoke('img:search', String(q)),
  fetch: (url) => ipcRenderer.invoke('img:fetch', String(url)),
})
// Fotos de coches que traen los juegos instalados (solo se manda el juego y el id del coche)
contextBridge.exposeInMainWorld('petrolCars', {
  list: (game) => ipcRenderer.invoke('car:list', String(game)),
  photo: (game, id) => ipcRenderer.invoke('car:photo', String(game), String(id)),
})
// Abrir en el Explorador la carpeta de mods de un juego, o elegirla a mano (solo se manda su id)
contextBridge.exposeInMainWorld('petrolMods', {
  open: (id) => ipcRenderer.invoke('mods:open', String(id)),
  pick: (id) => ipcRenderer.invoke('mods:pick', String(id)), // diálogo para elegirla a mano
})
// Tramos: pistas propias dentro de Assetto Corsa (la carpeta la decide el programa, no la página)
contextBridge.exposeInMainWorld('petrolTracks', {
  install: (id, files) => ipcRenderer.invoke('track:install', String(id), files),
  list: () => ipcRenderer.invoke('track:list'),
  open: (id) => ipcRenderer.invoke('track:open', String(id)),
  remove: (id) => ipcRenderer.invoke('track:remove', String(id)), // a la papelera
})
// El mismo tramo en Assetto Corsa Rally (lo construye el programa con acr-extrastages)
contextBridge.exposeInMainWorld('petrolAcr', {
  check: () => ipcRenderer.invoke('acr:check'), // '' si se puede; si no, el motivo
  list: () => ipcRenderer.invoke('acr:list'),
  install: (id, name, stageJson, collision, objects) => ipcRenderer.invoke('acr:install', String(id), name, stageJson, collision, objects),
  remove: (id) => ipcRenderer.invoke('acr:remove', String(id)),
  onStep: (fn) => {
    const listener = (_e, step) => fn(step)
    ipcRenderer.on('acr:step', listener)
    return () => ipcRenderer.removeListener('acr:step', listener)
  },
})
// Camiones: cartel sobre el juego, textos para directos, arranque con el PC y abrir TruckersMP/HaulMP
contextBridge.exposeInMainWorld('petrolTruck', {
  overlay: (data) => ipcRenderer.send('truck:overlay', data),
  stream: (files) => ipcRenderer.send('truck:stream', files),
  openStreamFolder: () => ipcRenderer.invoke('truck:stream-open'),
  autostart: (on) => ipcRenderer.invoke('truck:autostart', on),
  launch: (name) => ipcRenderer.invoke('truck:launch', String(name)),
  drivers: (game) => ipcRenderer.invoke('truck:drivers', String(game)), // camioneros contratados, de la partida guardada
})
// Coach en vivo: sus piezas encima del juego
contextBridge.exposeInMainWorld('petrolCoach', {
  overlay: (data) => ipcRenderer.send('coach:overlay', data),
  say: (text, voice) => ipcRenderer.invoke('coach:say', String(text), Number(voice)), // audio WAV, o null si no hay voz neuronal
  listen: (wav) => ipcRenderer.invoke('coach:listen', wav), // dictado local: {text} o {error}
  cancel: () => ipcRenderer.send('coach:cancel'), // descarta las frases que aún esperaban su turno
  screenId: (game) => ipcRenderer.invoke('coach:screen', game), // la ventana del juego que graba la cámara a bordo
})
// Comprobador de periféricos: lo que el programa de MOZA sabe de tu equipo (solo lectura)
contextBridge.exposeInMainWorld('petrolMoza', { read: () => ipcRenderer.invoke('moza:read') })
contextBridge.exposeInMainWorld('petrolTelemetry', {
  onPacket: listen('telemetry:packet'), // bytes UDP de Assetto Corsa
  onEvent: listen('telemetry:event'), // eventos ya interpretados (ACC, AC Rally…)
  onUdp: listen('telemetry:udp'), // paquetes UDP en bruto de BeamNG
  sync: (ids) => ipcRenderer.invoke('telemetry:sync', ids), // reconectar un simulador; devuelve qué fuente falla
  setupBeamng: () => ipcRenderer.invoke('telemetry:setup'), // activa la telemetría en los ajustes de BeamNG
  setGt7Ip: (ip) => ipcRenderer.send('gt7:ip', String(ip)), // IP de la consola con Gran Turismo 7
})
