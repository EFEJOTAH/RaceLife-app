/** Fila de filtros en forma de píldora (como los de la web de la F1). `value` undefined = «Todos». */
export function Chips({ label, options, value, onChange, all = 'Todos' }: { label: string; options: string[]; value?: string; onChange: (v?: string) => void; all?: string }) {
  if (options.length === 0) return null
  return (
    <div class="chips" role="group" aria-label={label}>
      <span class="chips-label">{label}</span>
      <button type="button" class={`chip${value === undefined ? ' on' : ''}`} aria-pressed={value === undefined} onClick={() => onChange(undefined)}>{all}</button>
      {options.map((o) => (
        <button type="button" key={o} class={`chip${value === o ? ' on' : ''}`} aria-pressed={value === o} onClick={() => onChange(value === o ? undefined : o)}>{o}</button>
      ))}
    </div>
  )
}
