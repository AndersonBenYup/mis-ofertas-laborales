import { metodoNoPermitido, ok, protegido } from '../http.js'
import { sincronizar } from '../sync.js'

/**
 * POST /api/sync — lanza una sincronización con Gmail a mano, desde el botón
 * "Sincronizar" de la web. El cron equivalente está en `sync-programado.mts`.
 */
export const sync = protegido(async (req) => {
  if (req.method !== 'POST') return metodoNoPermitido(['POST'])
  return ok(await sincronizar())
})

