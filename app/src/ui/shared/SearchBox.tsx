/** Cuadro de búsqueda por nombre. */
export function SearchBox({ value, onInput, label, placeholder = 'Buscar por nombre…' }: { value: string; onInput: (v: string) => void; label: string; placeholder?: string }) {
  return (
    <label class="search-box">
      <span aria-hidden="true">⌕</span>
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
