/** Un filtro desplegable. `value` undefined = sin filtrar, que es lo que dice `all`. Con menos de dos opciones no filtra nada y no sale. */
export function Pick({ label, options, value, onChange, all }: { label: string; options: string[]; value?: string; onChange: (v?: string) => void; all: string }) {
  if (options.length < 2 && value === undefined) return null
  return (
    <label>
      {label}
      <select value={value ?? ''} onChange={(e) => onChange(e.currentTarget.value || undefined)}>
        <option value="">{all}</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </label>
  )
}
