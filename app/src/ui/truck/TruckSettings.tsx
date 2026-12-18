// Ajustes de camiones: unidades, aviso de velocidad, cartel sobre el juego, directos, Discord y exportación.
import { useEffect, useState } from 'preact/hooks'
import { CSV_FIELDS, MODE_LABEL, type TruckGame, type TruckMode } from '../../truck/logbook'
import { fromUnit, speedUnit, toUnit } from '../../truck/units'
import { beep, isWebhook, postDiscord } from '../../truck/extras'
import { OVERLAY_FIELDS, OVERLAY_POSITIONS, savePrefs, type Prefs } from '../../truck/store'
import { Select } from './truckShared'

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label class="truck-check">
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
  const test = async (game: TruckGame) =>
    setStatus((await postDiscord(prefs.discord[game], `Prueba desde RaceLife (${game}).`)) ? 'Mensaje de prueba enviado.' : 'Discord no lo ha aceptado: revisa el enlace.')
  return (
    <>
      <section class="panel" aria-label="Unidades">
        <h2>Unidades y filtros</h2>
        <Select<'km' | 'mi'> label="Distancia" value={u.distance} options={[['km', 'Kilómetros'], ['mi', 'Millas']]} onChange={(distance) => save({ units: { ...u, distance } })} />
        <Select<'t' | 'lb'> label="Peso" value={u.mass} options={[['t', 'Toneladas'], ['lb', 'Libras']]} onChange={(mass) => save({ units: { ...u, mass } })} />
        <Select<'l' | 'gal'> label="Volumen" value={u.volume} options={[['l', 'Litros'], ['gal', 'Galones']]} onChange={(volume) => save({ units: { ...u, volume } })} />
        <Select<TruckGame | ''> label="Juego al abrir" value={prefs.game} options={[['', 'Todos'], ['ETS2', 'ETS2'], ['ATS', 'ATS']]} onChange={(game) => save({ game })} />
        <Select<TruckMode | ''> label="Modo al abrir" value={prefs.mode} options={[['', 'Todos'], ...(Object.entries(MODE_LABEL) as [TruckMode, string][])]} onChange={(mode) => save({ mode })} />
      </section>
      <section class="panel" aria-label="Mientras conduces">
        <h2>Mientras conduces</h2>
        <p class="muted">Solo en la app de Windows.</p>
        <Check label="Aviso sonoro al pasar de una velocidad" checked={prefs.beep.on} onChange={(on) => save({ beep: { ...prefs.beep, on } })} />
        <label>
          Avisar a partir de ({speedUnit(u)})
          <input type="number" min={10} value={Math.round(toUnit(prefs.beep.kmh, u))} onChange={(e) => { const v = Number(e.currentTarget.value); if (v > 0) save({ beep: { ...prefs.beep, kmh: fromUnit(v, u) } }) }} />
        </label>
        <Select<Prefs['beep']['sound']> label="Sonido" value={prefs.beep.sound} options={[['pitido', 'Pitido'], ['doble', 'Pitido doble'], ['campana', 'Campana']]} onChange={(sound) => save({ beep: { ...prefs.beep, sound } })} />
        <div class="actions"><button onClick={() => beep(prefs.beep.sound)}>Oír el sonido</button></div>
        <Check label="Cartel sobre el juego (con el juego en ventana o sin bordes)" checked={prefs.overlay.on} onChange={(on) => save({ overlay: { ...prefs.overlay, on } })} />
        <Select label="Posición del cartel" value={prefs.overlay.pos} options={OVERLAY_POSITIONS} onChange={(pos) => save({ overlay: { ...prefs.overlay, pos } })} />
        <fieldset class="truck-checks">
          <legend>Qué enseña el cartel</legend>
          {OVERLAY_FIELDS.map(([key, label]) => (
            <Check key={key} label={label} checked={prefs.overlay.fields.includes(key)} onChange={(on) => save({ overlay: { ...prefs.overlay, fields: toggle(prefs.overlay.fields, key, on) } })} />
          ))}
        </fieldset>
        <Check label="Archivos de texto para directos (OBS)" checked={prefs.stream} onChange={(stream) => save({ stream })} />
        {desktop && <div class="actions"><button onClick={async () => setStatus((await desktop.openStreamFolder()) ? '' : 'No se pudo abrir la carpeta.')}>Abrir la carpeta de los textos</button></div>}
        <Check label="Notificación de Windows al anotar una entrega" checked={prefs.notify} onChange={(notify) => save({ notify })} />
        {desktop && <Check label="Abrir RaceLife al encender el PC" checked={autostart} onChange={(on) => void desktop.autostart(on).then(setAutostart)} />}
      </section>
      <section class="panel" aria-label="Discord">
        <h2>Discord</h2>
        <p class="muted">Pega el enlace de un webhook de tu canal (Ajustes del canal → Integraciones) y cada entrega se publica sola. Se queda en este aparato; déjalo vacío para no mandar nada.</p>
        {(['ETS2', 'ATS'] as const).map((g) => (
          <label key={g}>
            Webhook para {g}
            <input type="password" autocomplete="off" value={prefs.discord[g]} onChange={(e) => save({ discord: { ...prefs.discord, [g]: e.currentTarget.value.trim() } })} />
            {prefs.discord[g] && !isWebhook(prefs.discord[g]) && <span class="muted">Ese enlace no es un webhook de Discord.</span>}
            {isWebhook(prefs.discord[g]) && <button type="button" onClick={() => void test(g)}>Enviar mensaje de prueba</button>}
          </label>
        ))}
      </section>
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
