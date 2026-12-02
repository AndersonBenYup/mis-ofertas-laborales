/**
 * Cliente de OpenRouter (API compatible con OpenAI) sobre `fetch`.
 *
 * Se usa para:
 *  1. Extraer ofertas estructuradas del texto de los correos de alerta, que es
 *     mucho más fiable que aplicar regex al HTML de LinkedIn/Computrabajo.
 *  2. Redactar borradores de correo, adaptar el CV a cada oferta y responder
 *     las preguntas que piden algunas postulaciones.
 *
 * OpenRouter da acceso a muchos modelos con una sola clave: el modelo se elige
 * con la variable OPENROUTER_MODEL sin tocar código.
 */

import { opcional, requerido } from './env.js'

const API_URL = 'https://openrouter.ai/api/v1/chat/completions'

/**
 * Modelo por defecto: `openrouter/free`, un enrutador que en cada llamada elige
 * un modelo gratuito disponible y que admite salidas estructuradas.
 *
 * Condiciones de los modelos gratuitos de OpenRouter:
 *  - ~50 peticiones al día (1000 si la cuenta compró alguna vez 10 $ de saldo).
 *    Una sincronización gasta una por correo de alerta: por eso SYNC_MAX_CORREOS
 *    es 15 por defecto.
 *  - Hay que permitirlos en https://openrouter.ai/settings/privacy: sus
 *    proveedores pueden registrar los datos enviados (tu CV y tus correos).
 *
 * Para fijar uno concreto, usa OPENROUTER_MODEL (p. ej.
 * `nvidia/nemotron-3.5-lightning:free`). Si no admite salidas estructuradas,
 * `limpiarJson` rescata el JSON igualmente.
 */
const MODELO_POR_DEFECTO = 'openrouter/free'

/**
 * Tope de tokens de salida. Es alto a propósito: muchos modelos gratuitos
 * «razonan» antes de contestar y ese razonamiento también consume tokens; con
 * un tope bajo se lo gastan entero pensando y devuelven la respuesta vacía.
 */
const MAX_TOKENS = 16000

/** Tiempo por intento si quien llama no indica otro. */
const TIEMPO_POR_DEFECTO_MS = 90_000

/** Intentos por petición: el enrutador gratuito elige otro modelo en cada uno. */
const INTENTOS = 2

export interface OpcionesIA {
  /** Tiempo máximo de cada intento, en milisegundos. */
  tiempoMaximoMs?: number
  /** Número de intentos ante respuesta vacía, tiempo agotado o error 5xx/429. */
  intentos?: number
}

/** JSON Schema (subconjunto compatible con el modo `strict` de OpenAI). */
export interface EsquemaJson {
  type: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean'
  description?: string
  properties?: Record<string, EsquemaJson>
  items?: EsquemaJson
  required?: string[]
  enum?: string[]
  additionalProperties?: boolean
}

interface RespuestaOpenRouter {
  choices?: {
    message?: { content?: string | null; refusal?: string | null; reasoning?: string | null }
  }[]
  error?: { message?: string; code?: number | string }
}

const modelo = (): string => opcional('OPENROUTER_MODEL') ?? MODELO_POR_DEFECTO

/** Error que merece otro intento: el siguiente puede caer en otro modelo. */
class ErrorReintentable extends Error {}

async function generar(
  prompt: string,
  opciones: { temperature: number; response_format?: Record<string, unknown> },
  { tiempoMaximoMs = TIEMPO_POR_DEFECTO_MS, intentos = INTENTOS }: OpcionesIA = {},
): Promise<string> {
  let ultimoError: unknown
  for (let intento = 1; intento <= intentos; intento++) {
    try {
      return await generarUnaVez(prompt, opciones, tiempoMaximoMs)
    } catch (error) {
      ultimoError = error
      const reintentable =
        error instanceof ErrorReintentable ||
        (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError'))
      if (!reintentable) throw error
      console.warn(`[ia] intento ${intento}/${intentos} fallido:`, (error as Error).message)
    }
  }
  if (ultimoError instanceof Error && ultimoError.name === 'TimeoutError') {
    throw new Error(
      'El modelo gratuito tardó demasiado en responder. Vuelve a intentarlo en un momento.',
    )
  }
  throw ultimoError
}

async function generarUnaVez(
  prompt: string,
  opciones: { temperature: number; response_format?: Record<string, unknown> },
  tiempoMaximoMs: number,
): Promise<string> {
  const respuesta = await fetch(API_URL, {
    signal: AbortSignal.timeout(tiempoMaximoMs),
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${requerido('OPENROUTER_API_KEY')}`,
      // Cabecera opcional de OpenRouter: identifica la app en su panel.
      'x-title': 'Mis Ofertas Laborales',
    },
    body: JSON.stringify({
      model: modelo(),
      messages: [{ role: 'user', content: prompt }],
      max_tokens: MAX_TOKENS,
      // Razonamiento corto: más rápido y deja tokens para la respuesta. Los
      // modelos que no razonan ignoran este parámetro.
      reasoning: { effort: 'low' },
      ...opciones,
    }),
  })

  let datos: RespuestaOpenRouter
  try {
    datos = (await respuesta.json()) as RespuestaOpenRouter
  } catch {
    throw new Error(`OpenRouter ${respuesta.status}: respuesta no válida`)
  }

  if (!respuesta.ok || datos.error) {
    const estado = respuesta.ok ? Number(datos.error?.code) || 500 : respuesta.status
    const detalle = datos.error?.message ?? 'error desconocido'
    const pistas: Record<number, string> = {
      400: ` — revisa que el modelo "${modelo()}" exista y admita salidas estructuradas`,
      401: ' — la OPENROUTER_API_KEY no es válida',
      402: ' — no te queda saldo en OpenRouter (o el modelo elegido no es gratuito)',
      404: ` — el modelo "${modelo()}" no existe, o no permitiste los modelos gratuitos en https://openrouter.ai/settings/privacy`,
      429: ' — alcanzaste el límite de los modelos gratuitos (unas 50 peticiones al día). Inténtalo más tarde o mañana',
    }
    const mensajeError = `OpenRouter ${estado}: ${detalle}${pistas[estado] ?? ''}`
    // Saturación o caída momentánea del proveedor gratuito: otro intento suele ir.
    if (estado >= 500) throw new ErrorReintentable(mensajeError)
    throw new Error(mensajeError)
  }

  const mensaje = datos.choices?.[0]?.message
  if (mensaje?.refusal) throw new Error(`El modelo rechazó la petición: ${mensaje.refusal}`)

  const texto = mensaje?.content?.trim()
  if (texto) return texto
  // Algunos modelos dejan la respuesta dentro del razonamiento.
  const razonamiento = mensaje?.reasoning ?? ''
  if (opciones.response_format && /\{[\s\S]*\}/.test(razonamiento)) return razonamiento
  throw new ErrorReintentable('El modelo gratuito devolvió una respuesta vacía')
}

/**
 * Algunos modelos envuelven el JSON en un bloque ```json … ``` o lo preceden
 * de texto aunque se les pida JSON puro. Se aísla el objeto antes de parsear.
 */
function limpiarJson(texto: string): string {
  const bloque = texto.match(/```(?:json)?\s*([\s\S]*?)```/)
  const candidato = (bloque ? bloque[1] : texto).trim()
  const inicio = candidato.indexOf('{')
  const fin = candidato.lastIndexOf('}')
  return inicio !== -1 && fin > inicio ? candidato.slice(inicio, fin + 1) : candidato
}

/**
 * Pide al modelo una respuesta que cumpla un esquema JSON y la parsea.
 *
 * @throws Error si la respuesta no es JSON válido.
 */
export async function generarJson<T>(
  prompt: string,
  esquema: EsquemaJson,
  nombre = 'respuesta',
  opcionesIA?: OpcionesIA,
): Promise<T> {
  const texto = await generar(
    // Se repite en el prompt por si el modelo elegido ignora `response_format`.
    `${prompt}\n\nResponde ÚNICAMENTE con un objeto JSON válido, sin texto adicional.`,
    {
      response_format: {
        type: 'json_schema',
        json_schema: { name: nombre, strict: true, schema: esquema },
      },
      // Temperatura baja: extraer y adaptar datos no es una tarea creativa.
      temperature: 0.1,
    },
    opcionesIA,
  )

  try {
    return JSON.parse(limpiarJson(texto)) as T
  } catch {
    throw new Error(`El modelo devolvió un JSON inválido: ${texto.slice(0, 200)}`)
  }
}

/** Pide al modelo texto libre (para redactar respuestas). */
export function generarTexto(prompt: string, temperature = 0.4): Promise<string> {
  return generar(prompt, { temperature })
}
