import type { Config } from '@netlify/functions'
import type { Actualizacion } from '../../shared/types'
import { fail, leerJson, metodoNoPermitido, ok, protegido } from '../lib/http'
import { actualizarActualizacion, listarActualizaciones } from '../lib/store'

/**
 * GET   /api/actualizaciones      — correos sobre el estado de tus postulaciones
 *                                   (respuestas de RRHH, entrevistas, rechazos).
 * PATCH /api/actualizaciones/:id  — archiva o marca como respondida.
 */
export default protegido(async (req) => {
  const url = new URL(req.url)

  if (req.method === 'GET') {
    return ok<Actualizacion[]>(await listarActualizaciones())
  }

  if (req.method === 'PATCH') {
    // El id viaja en el último segmento de la ruta: /api/actualizaciones/abc123
    const id = url.pathname.split('/').filter(Boolean).pop()
    if (!id || id === 'actualizaciones') {
      return fail(400, 'Falta el id en la ruta: PATCH /api/actualizaciones/:id')
    }

    const cuerpo = await leerJson(req)
    if (!cuerpo) return fail(400, 'Cuerpo JSON inválido')

    const cambios: Partial<Actualizacion> = {}
    if (typeof cuerpo.archivada === 'boolean') cambios.archivada = cuerpo.archivada
    if (typeof cuerpo.respondida === 'boolean') cambios.respondida = cuerpo.respondida

    if (Object.keys(cambios).length === 0) {
      return fail(400, 'Nada que actualizar: envía archivada o respondida')
    }

    const actualizada = await actualizarActualizacion(id, cambios)
    if (!actualizada) return fail(404, `No existe la actualización ${id}`)

    return ok(actualizada)
  }

  return metodoNoPermitido(['GET', 'PATCH'])
})

export const config: Config = {
  path: ['/api/actualizaciones', '/api/actualizaciones/:id'],
}
