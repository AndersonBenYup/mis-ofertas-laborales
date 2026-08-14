import type { Config } from '@netlify/functions'
import { metodoNoPermitido, ok, protegido } from '../lib/http'
import { sincronizar } from '../lib/sync'

/**
 * POST /api/sync — lanza una sincronización con Gmail a mano, desde el botón
 * "Sincronizar" de la web. El cron equivalente está en `sync-programado.mts`.
 */
export default protegido(async (req) => {
  if (req.method !== 'POST') return metodoNoPermitido(['POST'])
  return ok(await sincronizar())
})

export const config: Config = { path: '/api/sync' }
