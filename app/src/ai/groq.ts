// Hablar con Groq: una petición, sus errores en español y la lectura de lo que contesta. Qué se le pregunta está en places, cars y engineer.
const BASE = 'https://api.groq.com/openai/v1'
const DEFAULT_TIMEOUT_MS = 20_000
const WEB_TIMEOUT_MS = 60_000
const PREFERRED_MODELS = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant']
/** El modelo que navega por internet: «groq/compound-mini» se dio de baja el 21-09-2026; ahora la búsqueda es una herramienta de este modelo. */
export const WEB_MODEL = 'openai/gpt-oss-120b'
const WEB_TOOLS = { tools: [{ type: 'browser_search' }], tool_choice: 'required' }
const NOT_CHAT = /whisper|guard|tts|orpheus|embed/i

export const MSG = {
  badKey: 'La clave de Groq no es válida.',
  limit: 'Se alcanzó el límite de uso gratuito de Groq. Inténtalo más tarde.',
  busy: 'Groq no responde ahora. Inténtalo más tarde.',
  rejected: 'Groq rechazó la petición (puede que el modelo ya no exista). Vuelve a guardar la clave en Ajustes (menú lateral).',
  offline: 'Sin conexión. Vuelve a intentarlo cuando tengas internet.',
  timeout: 'Groq tardó demasiado. Inténtalo más tarde.',
  garbled: 'Groq devolvió una respuesta que no se entiende.',
  noModel: 'Esta clave no tiene ningún modelo de chat disponible.',
  nothing: 'La IA no devolvió nada utilizable.',
}

/** Error con un mensaje en español listo para enseñar. Nunca incluye la clave ni el texto del error original. */
export class GroqError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GroqError'
  }
}

/** Dependencias sustituibles para los tests. */
export interface GroqDeps {
  fetch?: typeof fetch
  timeoutMs?: number
}

const isAbort = (e: unknown) => (e as { name?: string } | null)?.name === 'AbortError'

/** Una petición sin reintentos. El mismo temporizador cubre la conexión y la lectura del cuerpo. */
async function call(path: string, key: string, init: RequestInit, deps: GroqDeps): Promise<unknown> {
  const send = deps.fetch ?? fetch
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  try {
    let res: Response
    try {
      res = await send(`${BASE}${path}`, {
        ...init,
        headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${key}` },
        signal: controller.signal,
      })
    } catch (e) {
      throw new GroqError(isAbort(e) ? MSG.timeout : MSG.offline)
    }
    if (res.status === 401 || res.status === 403) throw new GroqError(MSG.badKey)
    // 413: la petición sola ya pasa del cupo por minuto
    if (res.status === 429 || res.status === 413) throw new GroqError(MSG.limit)
    if (res.status === 400 || res.status === 404) throw new GroqError(MSG.rejected)
    if (!res.ok) throw new GroqError(MSG.busy)
    let text: string
    try {
      text = await res.text()
    } catch (e) {
      throw new GroqError(isAbort(e) ? MSG.timeout : MSG.offline)
    }
    try {
      return JSON.parse(text)
    } catch {
      throw new GroqError(MSG.garbled)
    }
  } finally {
    clearTimeout(timer)
  }
}

/** Comprueba la clave pidiendo la lista de modelos y elige uno de chat. */
export async function testKey(key: string, deps: GroqDeps = {}): Promise<{ model: string }> {
  const body = (await call('/models', key, { method: 'GET' }, deps)) as { data?: unknown }
  const ids = Array.isArray(body?.data)
    ? body.data.map((m) => (m as { id?: unknown } | null)?.id).filter((id): id is string => typeof id === 'string')
    : []
  const model = PREFERRED_MODELS.find((p) => ids.includes(p)) ?? ids.find((id) => !NOT_CHAT.test(id))
  if (!model) throw new GroqError(MSG.noModel)
  return { model }
}

export const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** El objeto JSON que viene en la respuesta, aunque el modelo lo rodee de texto. */
export function readJson(content: unknown): Record<string, unknown> {
  if (typeof content !== 'string') throw new GroqError(MSG.nothing)
  let data: unknown
  try {
    data = JSON.parse(content.slice(content.indexOf('{'), content.lastIndexOf('}') + 1))
  } catch {
    throw new GroqError(MSG.nothing)
  }
  if (!isRec(data)) throw new GroqError(MSG.nothing)
  return data
}

export interface Ask {
  system: string
  user: string
  model: string
  /** `json`: contesta con un objeto JSON. `web`: además busca antes en internet, y tarda más. */
  as?: 'json' | 'web'
  temperature?: number
  timeoutMs?: number
  /** ajustes propios de algunos modelos */
  extra?: Record<string, unknown>
}

/** Una pregunta al modelo; devuelve lo que contesta tal cual. */
export async function chat({ system, user, model, as, temperature = 0, timeoutMs = as === 'web' ? WEB_TIMEOUT_MS : DEFAULT_TIMEOUT_MS, extra }: Ask, key: string, deps: GroqDeps = {}): Promise<unknown> {
  const format = as === 'web' ? WEB_TOOLS : as === 'json' ? { response_format: { type: 'json_object' } } : {}
  const body = (await call(
    '/chat/completions',
    key,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, temperature, ...format, ...extra, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
    },
    { ...deps, timeoutMs: deps.timeoutMs ?? timeoutMs },
  )) as { choices?: { message?: { content?: unknown } }[] } | null
  return body?.choices?.[0]?.message?.content
}

/** Primero con el modelo que busca en internet (datos reales); si falla, con el de la clave. Con la clave mala no se insiste. */
export async function askWeb<T>(ask: { system: string; user: string; model: string }, read: (content: unknown) => T, key: string, deps: GroqDeps = {}): Promise<T> {
  try {
    return read(await chat({ ...ask, model: WEB_MODEL, as: 'web' }, key, deps))
  } catch (e) {
    if (e instanceof GroqError && e.message === MSG.badKey) throw e
    return read(await chat({ ...ask, as: 'json' }, key, deps))
  }
}

/** Las líneas que tengan algo que decir. */
export const lines = (...parts: (string | false | undefined)[]): string => parts.filter(Boolean).join('\n')
/** «No especificada», «n/a»…: el modelo rellena con esto lo que no sabe. */
export const NO_DATA = /no especificad|desconocid|no disponible|n\/a|sin datos/i

/** Lo que ha dicho el piloto por la radio, a texto. */
export async function transcribe(audio: Blob, key: string, deps: GroqDeps = {}): Promise<string> {
  const form = new FormData()
  form.append('file', audio, /mp4|aac/.test(audio.type) ? 'radio.m4a' : 'radio.webm') // el iPhone graba en mp4
  form.append('model', 'whisper-large-v3-turbo')
  // sin esto escribe «sub viraje», «piano» por «plano» y parecidos
  form.append('prompt', 'Radio entre un piloto de carreras y su ingeniero de pista: subviraje, sobreviraje, vértice, frenada, reparto de frenos, barra estabilizadora, caída, convergencia, diferencial, alerón, presiones, psi, pianos, rebufo, stint, boxes, undercut, delta.')
  form.append('language', 'es')
  const body = (await call('/audio/transcriptions', key, { method: 'POST', body: form }, deps)) as { text?: unknown }
  const text = body?.text
  if (typeof text !== 'string' || text.trim() === '') throw new GroqError('No te he oído. Repite.')
  return text.trim()
}
