// Ajustes de camiones: unidades, aviso de velocidad, cartel sobre el juego, directos, Discord y exportación.
import { useEffect, useState } from 'preact/hooks'
import { CSV_FIELDS } from '../../truck/csv'
import type { TruckMode } from '../../truck/logbook'
import { fromUnit, speedUnit, toUnit } from '../../truck/units'
import { beep, isWebhook, postDiscord } from '../../truck/extras'
import { OVERLAY_FIELDS, OVERLAY_POSITIONS, savePrefs, type Prefs } from '../../truck/store'
import { MODE_OPTIONS, Select } from './truckShared'

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label class="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.currentTarget.checked)} />
      {label}
    </label>
  )
}

const toggle = <T,>(list: T[], item: T, on: boolean) => (on ? [...list.filter((x) => x !== item), item] : list.filter((x) => x !== item))

export function TruckSettingsTab({ prefs }: { prefs: Prefs }) {
  const u = prefs.units
  const desktop = window.petrolTruck
  const [autostart, setAutostart] = useState(false)
  const [status, setStatus] = useState('')
  useEffect(() => void desktop?.autostart().then(setAutostart), [desktop])
  const save = (patch: Partial<Prefs>) => void savePrefs(patch)
  const test = async () =>
    setStatus((await postDiscord(prefs.discord.ETS2, 'Prueba desde RaceLife.')) ? 'Mensaje de prueba enviado.' : 'Discord no lo ha aceptado: revisa el enlace.')
  return (
    <>
      <section class="panel" aria-label="Unidades">
        <h2>Unidades y filtros</h2>
        <div class="truck-filters">
        <Select<'km' | 'mi'> label="Distancia" value={u.distance} options={[['km', 'Kilómetros'], ['mi', 'Millas']]} onChange={(distance) => save({ units: { ...u, distance } })} />
        <Select<'t' | 'lb'> label="Peso" value={u.mass} options={[['t', 'Toneladas'], ['lb', 'Libras']]} onChange={(mass) => save({ units: { ...u, mass } })} />
        <Select<'l' | 'gal'> label="Volumen" value={u.volume} options={[['l', 'Litros'], ['gal', 'Galones']]} onChange={(volume) => save({ units: { ...u, volume } })} />
        <Select<TruckMode | ''> label="Modo al abrir" value={prefs.mode} options={MODE_OPTIONS} onChange={(mode) => save({ mode })} />
        </div>
      </section>
      {/* avisos, cartel y Discord los hace el PC mientras conduces: en el móvil no pintan nada */}
      {desktop && <>
      <section class="panel" aria-label="Mientras conduces">
        <h2>Mientras conduces</h2>
        <Check label="Aviso sonoro al pasar de una velocidad" checked={prefs.beep.on} onChange={(on) => save({ beep: { ...prefs.beep, on } })} />
        <div class="truck-filters">
        <label>
          Avisar a partir de ({speedUnit(u)})
          <input type="number" min={10} value={Math.round(toUnit(prefs.beep.kmh, u))} onChange={(e) => { const v = Number(e.currentTarget.value); if (v > 0) save({ beep: { ...prefs.beep, kmh: fromUnit(v, u) } }) }} />
        </label>
        <Select<Prefs['beep']['sound']> label="Sonido" value={prefs.beep.sound} options={[['pitido', 'Pitido'], ['doble', 'Pitido doble'], ['campana', 'Campana']]} onChange={(sound) => save({ beep: { ...prefs.beep, sound } })} />
        <button type="button" onClick={() => beep(prefs.beep.sound)}>Oír el sonido</button>
        </div>
        <Check label="Cartel sobre el juego (con el juego en ventana o sin bordes)" checked={prefs.overlay.on} onChange={(on) => save({ overlay: { ...prefs.overlay, on } })} />
        <div class="truck-filters">
          <Select label="Posición del cartel" value={prefs.overlay.pos} options={OVERLAY_POSITIONS} onChange={(pos) => save({ overlay: { ...prefs.overlay, pos } })} />
        </div>
        <fieldset class="truck-checks">
          <legend>Qué enseña el cartel</legend>
          {OVERLAY_FIELDS.map(([key, label]) => (
            <Check key={key} label={label} checked={prefs.overlay.fields.includes(key)} onChange={(on) => save({ overlay: { ...prefs.overlay, fields: toggle(prefs.overlay.fields, key, on) } })} />
          ))}
        </fieldset>
        <Check label="Archivos de texto para directos (OBS)" checked={prefs.stream} onChange={(stream) => save({ stream })} />
        <div class="actions"><button type="button" onClick={async () => setStatus((await desktop.openStreamFolder()) ? '' : 'No se pudo abrir la carpeta.')}>Abrir la carpeta de los textos</button></div>
        <Check label="Notificación de Windows al anotar una entrega" checked={prefs.notify} onChange={(notify) => save({ notify })} />
        <Check label="Abrir RaceLife al encender el PC" checked={autostart} onChange={(on) => void desktop.autostart(on).then(setAutostart)} />
      </section>
      <section class="panel" aria-label="Discord">
        <h2>Discord</h2>
        <p class="muted">Pega el enlace de un webhook de tu canal (Ajustes del canal → Integraciones) y cada entrega se publica sola. Se queda en este aparato; déjalo vacío para no mandar nada.</p>
        <label>
          Webhook
          <input type="password" autocomplete="off" value={prefs.discord.ETS2} onChange={(e) => save({ discord: { ...prefs.discord, ETS2: e.currentTarget.value.trim() } })} />
          {prefs.discord.ETS2 && !isWebhook(prefs.discord.ETS2) && <span class="muted">Ese enlace no es un webhook de Discord.</span>}
        </label>
        {isWebhook(prefs.discord.ETS2) && <div class="actions"><button type="button" onClick={() => void test()}>Enviar mensaje de prueba</button></div>}
      </section>
      </>}
      <section class="panel" aria-label="Exportación">
        <h2>Exportar a CSV</h2>
        <Select<Prefs['csvSep']> label="Separador" value={prefs.csvSep} options={[[';', 'Punto y coma'], [',', 'Coma'], ['\t', 'Tabulador']]} onChange={(csvSep) => save({ csvSep })} />
        <fieldset class="truck-checks">
          <legend>Columnas</legend>
          {CSV_FIELDS.map(([name]) => (
            <Check key={name} label={name} checked={!prefs.csvSkip.includes(name)} onChange={(on) => save({ csvSkip: toggle(prefs.csvSkip, name, !on) })} />
          ))}
        </fieldset>
      </section>
      {status && <p class="notice" role="status">{status}</p>}
    </>
  )
}
