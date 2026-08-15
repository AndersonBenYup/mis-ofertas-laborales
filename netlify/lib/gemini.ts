/**
 * Cliente de la API de Gemini (Google AI Studio) sobre `fetch`.
 *
 * Se usa para dos cosas:
 *  1. Extraer ofertas estructuradas del texto de los correos de alerta, que es
 *     mucho más fiable que aplicar regex al HTML de LinkedIn/Computrabajo.
 *  2. Redactar borradores de respuesta a RRHH.
 */

import { opcional, requerido } from './env'

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models'

/**
 * Modelo por defecto: rápido y barato, suficiente para extraer y redactar.
 *
 * Se eligió un modelo *lite* por la cuota del plan gratuito, no por capricho:
 * una sincronización procesa hasta 25 correos y cada alerta cuesta una llamada,
 * mientras que `gemini-3.7-flash` corta el free tier en 5 peticiones y devuelve
 * 429. El lite aguanta el volumen y extrae ofertas igual de bien.
 *
 * Ojo también con los modelos viejos: Google los va cerrando a las cuentas
 * nuevas — `gemini-2.5-flash` empezó a devolver 404 por eso. Si vuelve a pasar,
 * mira qué acepta tu clave con:
 *
 *   curl -H "x-goog-api-key: $GEMINI_API_KEY" \
 *     https://generativelanguage.googleapis.com/v1beta/models
 *
 * y ajusta esto o la variable GEMINI_MODEL.
 */
const MODELO_POR_DEFECTO = 'gemini-3.5-flash-lite'

/** Subconjunto de OpenAPI que acepta Gemini en `responseSchema`. */
export interface EsquemaGemini {
  type: 'OBJECT' | 'ARRAY' | 'STRING' | 'NUMBER' | 'INTEGER' | 'BOOLEAN'
  description?: string
  properties?: Record<string, EsquemaGemini>
  items?: EsquemaGemini
  required?: string[]
  enum?: string[]
  nullable?: boolean
}

interface RespuestaGemini {
  candidates?: { content?: { parts?: { text?: string }[] } }[]
  promptFeedback?: { blockReason?: string }
  error?: { message?: string }
}

const modelo = (): string => opcional('GEMINI_MODEL') ?? MODELO_POR_DEFECTO

async function generar(
  prompt: string,
  generationConfig: Record<string, unknown>,
): Promise<string> {
  const respuesta = await fetch(`${API_BASE}/${modelo()}:generateContent`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-goog-api-key': requerido('GEMINI_API_KEY'),
    },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig,
    }),
  })

  const datos = (await respuesta.json()) as RespuestaGemini

  if (!respuesta.ok) {
    const detalle = datos.error?.message ?? 'error desconocido'
    // Un 404 aquí casi nunca es una ruta mal escrita: es el modelo, que Google
    // retiró o cerró a las cuentas nuevas. Decirlo evita perseguir el error.
    const pista =
      respuesta.status === 404
        ? ` — el modelo "${modelo()}" no está disponible para tu clave; cambia GEMINI_MODEL por uno vigente`
        : ''
    throw new Error(`Gemini ${respuesta.status}: ${detalle}${pista}`)
  }
  if (datos.promptFeedback?.blockReason) {
    throw new Error(`Gemini bloqueó la petición: ${datos.promptFeedback.blockReason}`)
  }

  const texto = datos.candidates?.[0]?.content?.parts?.[0]?.text
  if (!texto) throw new Error('Gemini devolvió una respuesta vacía')
  return texto
}

/**
 * Pide a Gemini una respuesta que cumpla un esquema JSON y la parsea.
 *
 * @throws Error si la respuesta no es JSON válido.
 */
export async function generarJson<T>(prompt: string, esquema: EsquemaGemini): Promise<T> {
  const texto = await generar(prompt, {
    responseMimeType: 'application/json',
    responseSchema: esquema,
    // Temperatura baja: extraer datos es una tarea determinista, no creativa.
    temperature: 0.1,
  })

  try {
    return JSON.parse(texto) as T
  } catch {
    throw new Error(`Gemini devolvió un JSON inválido: ${texto.slice(0, 200)}`)
  }
}

/** Pide a Gemini texto libre (para redactar respuestas). */
export function generarTexto(prompt: string, temperature = 0.4): Promise<string> {
  return generar(prompt, { temperature })
}
