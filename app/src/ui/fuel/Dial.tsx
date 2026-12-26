import { useEffect, useRef } from 'preact/hooks'
import { parseNum } from '../../lib/format'

/** Un número con sus botones de menos y más. Si los dejas pulsados, sigue solo. */
export function Dial({ label, unit, value, onChange, step, min = 0, first = 0 }: { label: string; unit: string; value: string; onChange: (v: string) => void; step: number; min?: number; /** por dónde empieza al darle a «más» si está vacío */ first?: number }) {
  const n = parseNum(value) ?? 0, to = (v: number) => onChange(String(Math.max(min, Math.round(v * 100) / 100)).replace('.', ','))
  const add = useRef<(by: number) => void>(() => undefined), timer = useRef(0), ran = useRef(false)
  add.current = (by) => to(parseNum(value) === undefined && first ? first : n + by)
  const stop = () => clearTimeout(timer.current)
  useEffect(() => stop, [])
  const hold = (by: number) => {
    ran.current = false
    const next = (wait: number) => { timer.current = window.setTimeout(() => { ran.current = true; add.current(by); next(70) }, wait) }
    stop()
    next(420)
  }
  const button = (by: number, sign: string, name: string) => (
    <button type="button" aria-label={`${name}, ${label}`} disabled={by < 0 && n <= min} onPointerDown={() => hold(by)} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()} onClick={() => { if (!ran.current) add.current(by); ran.current = false }}>{sign}</button>
  )
  return (
    <div class="dial">
      <span>{label}</span>
      <div>
        {button(-step, '−', 'Menos')}
        <label><input inputMode="decimal" enterkeyhint="done" aria-label={label} value={value} placeholder="—" onInput={(e) => onChange(e.currentTarget.value)} /><small>{unit}</small></label>
        {button(step, '+', 'Más')}
      </div>
    </div>
  )
}
