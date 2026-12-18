import { useRef, useState } from 'preact/hooks'
import { COLOR_FIELDS, type ColorId, type Colors, DEFAULT_COLORS, getColors, setColors } from '../../lib/colors'

/** Ajusta los colores de la app al gusto: se aplican al momento y se guardan en este dispositivo. */
export function ColorPicker() {
  const [colors, setCurrent] = useState<Colors>(getColors())
  // el último valor va en una referencia: el selector dispara muchos eventos seguidos antes de volver a pintar
  const latest = useRef(colors)
  const change = (patch: Partial<Colors>) => {
    latest.current = { ...latest.current, ...patch }
    setColors(latest.current)
    setCurrent(latest.current)
  }
  const isDefault = COLOR_FIELDS.every((f) => colors[f.id] === DEFAULT_COLORS[f.id])
  return (
    <div class="panel">
      <h2>Colores</h2>
      <p class="muted">Ajusta los colores de la app a tu gusto. Los muy oscuros se aclaran solos para que el texto se lea.</p>
      <div class="color-grid">
        {COLOR_FIELDS.map((f) => (
          <label class="color-row" key={f.id}>
            <input
              type="color"
              value={colors[f.id]}
              onInput={(e) => change({ [f.id as ColorId]: (e.currentTarget as HTMLInputElement).value })}
            />
            <span>
              <b>{f.label}</b>
              <small>{f.hint}</small>
            </span>
          </label>
        ))}
      </div>
      <button type="button" disabled={isDefault} onClick={() => change(DEFAULT_COLORS)}>Restablecer colores</button>
    </div>
  )
}
