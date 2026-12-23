export type Msg = { ok: boolean; text: string }

/** El aviso de cómo ha ido una acción; sin mensaje no pinta nada. */
export const Notice = ({ msg }: { msg?: Msg }) =>
  msg ? <p class={msg.ok ? 'notice ok' : 'notice bad'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p> : null
