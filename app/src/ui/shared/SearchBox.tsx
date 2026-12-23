/** Cuadro de búsqueda por nombre. */
export function SearchBox({ value, onInput, label, placeholder = 'Buscar por nombre…' }: { value: string; onInput: (v: string) => void; label: string; placeholder?: string }) {
  return (
    <label class="search-box">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></svg>
      <input
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={label}
        autocomplete="off"
        spellcheck={false}
        onInput={(e) => onInput((e.currentTarget as HTMLInputElement).value)}
      />
    </label>
  )
}
