/**
 * Cliente de OpenRouter (API compatible con OpenAI) sobre `fetch`.
 *
 * Se usa para dos cosas:
 *  1. Extraer ofertas estructuradas del texto de los correos de alerta, que es
 *     mucho más fiable que aplicar regex al HTML de LinkedIn/Computrabajo.
 *  2. Redactar borradores de respuesta a RRHH.
 *
 * OpenRouter da acceso a muchos modelos con una sola clave: el modelo se elige
 * con la variable OPENROUTER_MODEL sin tocar código.
 */

import { opcional, requerido } from './env.js'

const API_URL = 'https://openrouter.ai/api/v1/chat/completions'

/**
 * Modelo por defecto: rápido y barato, suficiente para extraer y redactar, y
 * compatible con salidas estructuradas (`response_format: json_schema`).
 *
 * Una sincronización procesa hasta 25 correos y cada alerta cuesta una
 * llamada, así que conviene un modelo económico. Si eliges otro, comprueba en
 * https://openrouter.ai/models que admita "structured outputs".
 */
const MODELO_POR_DEFECTO = 'google/gemini-3.5-flash-lite'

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
  choices?: { message?: { content?: string | null; refusal?: string | null } }[]
  error?: { message?: string; code?: number | string }
}

const modelo = (): string => opcional('OPENROUTER_MODEL') ?? MODELO_POR_DEFECTO

async function generar(
  prompt: string,
  opciones: { temperature: number; response_format?: Record<string, unknown> },
): Promise<string> {
  const respuesta = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${requerido('OPENROUTER_API_KEY')}`,
      // Cabeceras opcionales de OpenRouter: identifican la app en su panel.
      'x-title': 'Mis Ofertas Laborales',
    },
    body: JSON.stringify({
      model: modelo(),
      messages: [{ role: 'user', content: prompt }],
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
    const detalle = datos.error?.message ?? 'error desconocido'
    const pistas: Record<number, string> = {
      400: ` — revisa que el modelo "${modelo()}" exista y admita salidas estructuradas`,
      401: ' — la OPENROUTER_API_KEY no es válida',
      402: ' — no te queda saldo en OpenRouter',
      404: ` — el modelo "${modelo()}" no existe; cambia OPENROUTER_MODEL`,
      429: ' — límite de peticiones alcanzado, inténtalo en un rato',
    }
    throw new Error(`OpenRouter ${respuesta.status}: ${detalle}${pistas[respuesta.status] ?? ''}`)
  }

  const mensaje = datos.choices?.[0]?.message
  if (mensaje?.refusal) throw new Error(`El modelo rechazó la petición: ${mensaje.refusal}`)

  const texto = mensaje?.content
  if (!texto) throw new Error('OpenRouter devolvió una respuesta vacía')
  return texto
}

/**
 * Algunos modelos envuelven el JSON en un bloque ```json … ``` aunque se les
 * pida JSON puro. Se quita el envoltorio antes de parsear.
 */
function limpiarJson(texto: string): string {
  const bloque = texto.match(/```(?:json)?\s*([\s\S]*?)```/)
  return (bloque ? bloque[1] : texto).trim()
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
): Promise<T> {
  const texto = await generar(
    // Se repite en el prompt por si el modelo elegido ignora `response_format`.
    `${prompt}\n\nResponde ÚNICAMENTE con un objeto JSON válido, sin texto adicional.`,
    {
      response_format: {
        type: 'json_schema',
        json_schema: { name: nombre, strict: true, schema: esquema },
      },
      // Temperatura baja: extraer datos es una tarea determinista, no creativa.
      temperature: 0.1,
    },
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
