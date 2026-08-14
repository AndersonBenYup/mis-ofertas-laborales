import type { Config } from '@netlify/functions'
import type { EstadoPostulacion, Oferta } from '../../shared/types'
import { esPerfilValido } from '../lib/cv'
import { fail, leerJson, metodoNoPermitido, ok, protegido } from '../lib/http'
import { actualizarOferta, listarOfertas } from '../lib/store'

const ESTADOS: EstadoPostulacion[] = [
  'nueva',
  'postulada',
  'entrevista',
  'rechazada',
  'descartada',
]

const esEstadoValido = (valor: unknown): valor is EstadoPostulacion =>
  typeof valor === 'string' && ESTADOS.includes(valor as EstadoPostulacion)

/**
 * GET   /api/ofertas      — lista todas las ofertas detectadas.
 * PATCH /api/ofertas/:id  — cambia el estado o el perfil de CV de una oferta.
 */
export default protegido(async (req) => {
  const url = new URL(req.url)

  if (req.method === 'GET') {
    return ok<Oferta[]>(await listarOfertas())
  }

  if (req.method === 'PATCH') {
    // El id viaja en el último segmento de la ruta: /api/ofertas/abc123
    const id = url.pathname.split('/').filter(Boolean).pop()
    if (!id || id === 'ofertas') {
      return fail(400, 'Falta el id de la oferta en la ruta: PATCH /api/ofertas/:id')
    }

    const cuerpo = await leerJson(req)
    if (!cuerpo) return fail(400, 'Cuerpo JSON inválido')

    const cambios: Partial<Oferta> = {}

    if (cuerpo.estado !== undefined) {
      if (!esEstadoValido(cuerpo.estado)) {
        return fail(400, `Estado inválido. Válidos: ${ESTADOS.join(', ')}`)
      }
      cambios.estado = cuerpo.estado
    }

    if (cuerpo.perfilEnviado !== undefined) {
      if (!esPerfilValido(cuerpo.perfilEnviado)) {
        return fail(400, 'Perfil de CV inválido. Válidos: tech, general')
      }
      cambios.perfilEnviado = cuerpo.perfilEnviado
    }

    if (typeof cuerpo.correoContacto === 'string') {
      cambios.correoContacto = cuerpo.correoContacto.trim() || undefined
    }

    if (Object.keys(cambios).length === 0) {
      return fail(400, 'Nada que actualizar: envía estado, perfilEnviado o correoContacto')
    }

    const actualizada = await actualizarOferta(id, cambios)
    if (!actualizada) return fail(404, `No existe la oferta ${id}`)

    return ok(actualizada)
  }

  return metodoNoPermitido(['GET', 'PATCH'])
})

export const config: Config = { path: ['/api/ofertas', '/api/ofertas/:id'] }
