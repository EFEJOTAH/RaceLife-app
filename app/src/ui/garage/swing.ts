/** Un péndulo amortiguado: ángulo (rad) y velocidad angular. */
export interface Pendulum {
  a: number
  v: number
}

/** Avanza el péndulo y devuelve su aceleración; `drive` es el empujón de quien lo sostiene y `down`, hacia dónde cae la gravedad. */
export function swing(p: Pendulum, dt: number, stiffness: number, damping: number, drive = 0, down = 0): number {
  const accel = -stiffness * Math.sin(p.a - down) - damping * p.v + drive
  p.v += accel * dt
  p.a = Math.max(-0.55, Math.min(0.55, p.a + p.v * dt))
  return accel
}

export interface Sway { hang: Pendulum; key: Pendulum; fob: Pendulum; twist: Pendulum }

/** Empujón más fuerte que admite un llavero (rad/s): más inclinada, la llave pierde sus proporciones. */
const PUSH = 0.45

/** Toque del ratón: se mece, pero apenas gira sobre sí misma, que es lo que la deforma. */
export function nudge(h: Sway, v: number) {
  h.hang.v = Math.max(-PUSH, Math.min(PUSH, h.hang.v + v))
  h.twist.v = Math.max(-PUSH, Math.min(PUSH, h.twist.v + v * 0.2))
}

/** Cada pieza es un péndulo colgado del anterior. Muy frenados: en torno a un segundo ya cuelgan rectos. */
export function sway(h: Sway, dt: number, down = 0) {
  const pull = swing(h.hang, dt, 34, 5, 0, down)
  swing(h.key, dt, 58, 7, -pull * 0.5)
  swing(h.fob, dt, 44, 6, -pull * 0.6)
  swing(h.twist, dt, 16, 6)
}
