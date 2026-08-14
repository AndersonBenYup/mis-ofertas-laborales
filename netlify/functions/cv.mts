import type { Config } from '@netlify/functions'
import { listarCVs } from '../lib/cv'
import { metodoNoPermitido, ok, protegido } from '../lib/http'

/**
 * GET /api/cv — estado de los CVs almacenados.
 *
 * Devuelve qué perfiles tienen archivo y cuánto ocupan. No sirve el contenido:
 * los CVs solo se leen para adjuntarlos a un correo, nunca se exponen por HTTP.
 */
export default protegido(async (req) => {
  if (req.method !== 'GET') return metodoNoPermitido(['GET'])
  return ok(await listarCVs())
})

export const config: Config = { path: '/api/cv' }
