import type { Config } from '@netlify/functions'
import type { Actualizacion } from '../../shared/types'
import { metodoNoPermitido, ok, protegido } from '../lib/http'
import { listarActualizaciones } from '../lib/store'

/**
 * GET /api/actualizaciones — correos sobre el estado de tus postulaciones
 * (respuestas de RRHH, entrevistas, rechazos).
 */
export default protegido(async (req) => {
  if (req.method !== 'GET') return metodoNoPermitido(['GET'])
  return ok<Actualizacion[]>(await listarActualizaciones())
})

export const config: Config = { path: '/api/actualizaciones' }
