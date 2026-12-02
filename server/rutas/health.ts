import { createHash } from 'node:crypto'
import { metodoNoPermitido, ok, protegido } from '../http.js'
import { leerUltimaSync } from '../store.js'

/**
 * GET /api/health — comprobación rápida de que las funciones responden y de qué
 * variables de entorno están configuradas (sin revelar sus valores).
 */
export const health = protegido(async (req) => {
  if (req.method !== 'GET') return metodoNoPermitido(['GET'])

  const configurada = (nombre: string): boolean => Boolean(process.env[nombre]?.trim())

  return ok({
    status: 'ok',
    timestamp: new Date().toISOString(),
    variables: {
      GMAIL_CLIENT_ID: configurada('GMAIL_CLIENT_ID'),
      GMAIL_CLIENT_SECRET: configurada('GMAIL_CLIENT_SECRET'),
      GMAIL_REFRESH_TOKEN: configurada('GMAIL_REFRESH_TOKEN'),
      OPENROUTER_API_KEY: configurada('OPENROUTER_API_KEY'),
      ALMACEN_REDIS: Boolean(
        (process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL)?.trim(),
      ),
    },
    // Huella corta (SHA-256, 8 caracteres) y longitud de cada credencial de
    // Gmail: permite comprobar que el valor desplegado es idéntico al del .env
    // local sin exponerlo. Ocho caracteres de hash no permiten reconstruirlo.
    huellas: Object.fromEntries(
      ['GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN'].map((nombre) => {
        const valor = process.env[nombre]?.trim() ?? ''
        const hash = createHash('sha256').update(valor).digest('hex').slice(0, 8)
        return [nombre, valor ? `${hash} (len ${valor.length})` : 'vacía']
      }),
    ),
    // Si la base de datos aún no está conectada, el resto del diagnóstico sigue
    // siendo útil: por eso no se deja que el error tumbe la respuesta.
    ultimaSync: await leerUltimaSync().catch(() => null),
  })
})

