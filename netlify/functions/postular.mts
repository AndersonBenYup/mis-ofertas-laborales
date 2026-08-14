import type { Config } from '@netlify/functions'
import { esPerfilValido, leerCV } from '../lib/cv'
import { enviarCorreo } from '../lib/gmail'
import { fail, leerJson, metodoNoPermitido, ok, protegido } from '../lib/http'
import { actualizarOferta, obtenerOferta } from '../lib/store'

const esCorreoValido = (valor: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor)

/**
 * POST /api/postular — envía la postulación con el CV que elijas adjunto.
 *
 * Body: `{ ofertaId, perfil, correoDestino, asunto, cuerpo }`
 *
 * Al enviarse, la oferta pasa a estado `postulada` y se registra qué CV se
 * mandó, para que después sepas con qué perfil postulaste a cada empresa.
 */
export default protegido(async (req) => {
  if (req.method !== 'POST') return metodoNoPermitido(['POST'])

  const cuerpo = await leerJson(req)
  if (!cuerpo) return fail(400, 'Cuerpo JSON inválido')

  const ofertaId = typeof cuerpo.ofertaId === 'string' ? cuerpo.ofertaId.trim() : ''
  const correoDestino =
    typeof cuerpo.correoDestino === 'string' ? cuerpo.correoDestino.trim() : ''
  const asunto = typeof cuerpo.asunto === 'string' ? cuerpo.asunto.trim() : ''
  const textoCorreo = typeof cuerpo.cuerpo === 'string' ? cuerpo.cuerpo.trim() : ''

  if (!ofertaId) return fail(400, 'Falta ofertaId')
  if (!esPerfilValido(cuerpo.perfil)) {
    return fail(400, "Falta 'perfil' o no es válido (tech | general)")
  }
  if (!correoDestino || !esCorreoValido(correoDestino)) {
    return fail(400, 'correoDestino no es un email válido')
  }
  if (!asunto) return fail(400, 'Falta el asunto')
  if (!textoCorreo) return fail(400, 'Falta el cuerpo del correo')

  const oferta = await obtenerOferta(ofertaId)
  if (!oferta) return fail(404, `No existe la oferta ${ofertaId}`)

  // Leemos el CV antes de enviar: si falta el archivo, mejor fallar aquí que
  // mandar una postulación sin adjunto.
  const cv = await leerCV(cuerpo.perfil)

  const { id: mensajeId } = await enviarCorreo({
    para: correoDestino,
    asunto,
    cuerpo: textoCorreo,
    adjuntos: [{ nombre: cv.nombre, mimeType: cv.mimeType, contenido: cv.contenido }],
  })

  const actualizada = await actualizarOferta(ofertaId, {
    estado: 'postulada',
    perfilEnviado: cuerpo.perfil,
    fechaPostulacion: new Date().toISOString(),
    correoContacto: correoDestino,
  })

  return ok({ mensajeId, adjunto: cv.nombre, oferta: actualizada })
})

export const config: Config = { path: '/api/postular' }
