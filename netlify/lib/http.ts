/** Helpers para construir respuestas JSON en las funciones de Netlify (v2). */

import type { ApiResponse } from '../../shared/types'
import { comprobarAcceso } from './auth'

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' }

/** Respuesta 200 con el envoltorio `{ ok: true, data }`. */
export function ok<T>(data: T, status = 200): Response {
  const body: ApiResponse<T> = { ok: true, data }
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS })
}

/** Respuesta de error con el envoltorio `{ ok: false, error }`. */
export function fail(status: number, error: string): Response {
  const body: ApiResponse<never> = { ok: false, error }
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS })
}

/** 405 con la cabecera `Allow` correcta. */
export function metodoNoPermitido(permitidos: string[]): Response {
  const body: ApiResponse<never> = { ok: false, error: 'Método no permitido' }
  return new Response(JSON.stringify(body), {
    status: 405,
    headers: { ...JSON_HEADERS, allow: permitidos.join(', ') },
  })
}

/**
 * Envoltorio único de todas las funciones HTTP: exige la clave de acceso y
 * convierte cualquier excepción en un JSON 500, en vez del HTML de error por
 * defecto de Netlify.
 *
 * Al vivir la comprobación aquí, una función nueva queda protegida por el mero
 * hecho de seguir el patrón de las demás; no hay forma de olvidarse de ella.
 */
export function protegido(
  handler: (req: Request) => Promise<Response>,
): (req: Request) => Promise<Response> {
  return async (req) => {
    try {
      const acceso = comprobarAcceso(req)
      if (acceso === 'sin-configurar') {
        return fail(
          500,
          'Falta la variable APP_CLAVE. Defínela en .env (local) y en Netlify → Site configuration → Environment variables.',
        )
      }
      if (acceso === 'denegado') return fail(401, 'Clave de acceso incorrecta')

      return await handler(req)
    } catch (error) {
      const mensaje = error instanceof Error ? error.message : 'Error inesperado'
      console.error('[api] fallo no controlado:', error)
      return fail(500, mensaje)
    }
  }
}

/** Lee y parsea el cuerpo JSON de la petición; devuelve `null` si no es válido. */
export async function leerJson(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const data: unknown = await req.json()
    return typeof data === 'object' && data !== null && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}
