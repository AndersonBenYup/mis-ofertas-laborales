import type { Config } from '@netlify/functions'
import { metodoNoPermitido, ok, protegido } from '../lib/http'
import { leerUltimaSync } from '../lib/store'

/**
 * GET /api/health — comprobación rápida de que las funciones responden y de qué
 * variables de entorno están configuradas (sin revelar sus valores).
 */
export default protegido(async (req) => {
  if (req.method !== 'GET') return metodoNoPermitido(['GET'])

  const configurada = (nombre: string): boolean => Boolean(process.env[nombre]?.trim())

  return ok({
    status: 'ok',
    timestamp: new Date().toISOString(),
    variables: {
      GMAIL_CLIENT_ID: configurada('GMAIL_CLIENT_ID'),
      GMAIL_CLIENT_SECRET: configurada('GMAIL_CLIENT_SECRET'),
      GMAIL_REFRESH_TOKEN: configurada('GMAIL_REFRESH_TOKEN'),
      GEMINI_API_KEY: configurada('GEMINI_API_KEY'),
    },
    ultimaSync: await leerUltimaSync(),
  })
})

export const config: Config = { path: '/api/health' }
