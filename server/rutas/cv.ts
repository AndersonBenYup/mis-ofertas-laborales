import { listarCVs } from '../cv.js'
import { metodoNoPermitido, ok, protegido } from '../http.js'

/**
 * GET /api/cv — estado de los CVs almacenados.
 *
 * Devuelve qué perfiles tienen archivo y cuánto ocupan. No sirve el contenido:
 * los CVs solo se leen para adjuntarlos a un correo, nunca se exponen por HTTP.
 */
export const cv = protegido(async (req) => {
  if (req.method !== 'GET') return metodoNoPermitido(['GET'])
  return ok(await listarCVs())
})

