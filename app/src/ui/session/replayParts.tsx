import type { Pedal } from '../../analysis/pedalMarks'

const ICONS = {
  start: 'M6 5v14M19 5l-10 7 10 7z', play: 'M8 5l11 7-11 7z', pause: 'M8 5v14M16 5v14',
  in: 'M12 5v14M5 12h14', out: 'M5 12h14', all: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  more: 'M4 8h9M19 8h1M4 16h2M12 16h8M16 5.5v5M9 13.5v5',
}
export function Icon({ name }: { name: keyof typeof ICONS }) {
  return <svg class="rp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>
}

export const PEDAL_COLOR: Record<Pedal, string> = { brake: '#ff5347', gas: '#2ee06a', coast: '#f5b83d' }
