import type { Config } from '@netlify/functions'
import { esPerfilValido, leerCV } from '../lib/cv'
import { cabecera, enviarCorreo, obtenerMensaje } from '../lib/gmail'
import { fail, leerJson, metodoNoPermitido, ok, protegido } from '../lib/http'
import { marcarRespondida, obtenerActualizacion } from '../lib/store'

/**
 * POST /api/responder — envía tu respuesta a un correo de RRHH, dentro del
 * mismo hilo de Gmail para que el reclutador la vea enhebrada.
 *
 * Body: `{ actualizacionId, asunto, cuerpo, perfil? }`
 * Si mandas `perfil`, adjunta también ese CV (útil cuando te lo vuelven a pedir).
 */
export default protegido(async (req) => {
  if (req.method !== 'POST') return metodoNoPermitido(['POST'])

  const cuerpo = await leerJson(req)
  if (!cuerpo) return fail(400, 'Cuerpo JSON inválido')

  const actualizacionId =
    typeof cuerpo.actualizacionId === 'string' ? cuerpo.actualizacionId.trim() : ''
  const asunto = typeof cuerpo.asunto === 'string' ? cuerpo.asunto.trim() : ''
  const textoCorreo = typeof cuerpo.cuerpo === 'string' ? cuerpo.cuerpo.trim() : ''

  if (!actualizacionId) return fail(400, 'Falta actualizacionId')
  if (!asunto) return fail(400, 'Falta el asunto')
  if (!textoCorreo) return fail(400, 'Falta el cuerpo del correo')

  const actualizacion = await obtenerActualizacion(actualizacionId)
  if (!actualizacion) return fail(404, `No existe la actualización ${actualizacionId}`)

  // Adjuntar CV es opcional al responder.
  const adjuntos = []
  if (cuerpo.perfil !== undefined) {
    if (!esPerfilValido(cuerpo.perfil)) {
      return fail(400, "'perfil' no es válido (tech | general)")
    }
    const cv = await leerCV(cuerpo.perfil)
    adjuntos.push({ nombre: cv.nombre, mimeType: cv.mimeType, contenido: cv.contenido })
  }

  // El `Message-ID` original hace que los clientes de correo enhebren bien la
  // respuesta; sin él, algunos la muestran como un correo suelto.
  const original = await obtenerMensaje(actualizacion.mensajeId)
  const messageId = cabecera(original, 'Message-ID')

  const { id: mensajeId } = await enviarCorreo({
    para: actualizacion.correoRemitente,
    asunto,
    cuerpo: textoCorreo,
    adjuntos: adjuntos.length > 0 ? adjuntos : undefined,
    hiloId: actualizacion.hiloId,
    enRespuestaA: messageId || undefined,
  })

  await marcarRespondida(actualizacionId)

  return ok({ mensajeId, para: actualizacion.correoRemitente })
})

export const config: Config = { path: '/api/responder' }
