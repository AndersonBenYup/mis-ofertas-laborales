import type { Config } from '@netlify/functions'
import type { BorradorRespuesta } from '../../shared/types'
import { generarJson, type EsquemaGemini } from '../lib/gemini'
import { fail, leerJson, metodoNoPermitido, ok, protegido } from '../lib/http'
import { leerPerfil, perfilComoTexto } from '../lib/perfil'
import { obtenerActualizacion, obtenerOferta } from '../lib/store'

const ESQUEMA_BORRADOR: EsquemaGemini = {
  type: 'OBJECT',
  properties: {
    asunto: { type: 'STRING', description: 'Asunto del correo' },
    cuerpo: { type: 'STRING', description: 'Cuerpo del correo en texto plano' },
  },
  required: ['asunto', 'cuerpo'],
}

/**
 * Reglas comunes a los dos tipos de borrador.
 *
 * La instrucción de no inventar datos es deliberada: el modelo responde con
 * entusiasmo, pero solo sobre lo que consta en tu perfil real. Si algo no
 * aparece, lo dice en positivo sin afirmar experiencia que no tienes.
 */
const REGLAS = [
  'Escribe en español de Perú, en tono profesional y cercano, sin sonar robótico.',
  'Sé breve: entre 120 y 200 palabras.',
  'Responde con actitud positiva y disposición.',
  'NUNCA inventes experiencia, estudios, certificaciones ni cifras que no estén en el perfil.',
  'Si preguntan por algo que no está en el perfil, responde con disposición a aprenderlo o a facilitarlo, sin afirmar que ya lo tienes.',
  'No uses marcadores de plantilla como [nombre] ni corchetes: el correo debe poder enviarse tal cual.',
  'Firma con el nombre del candidato.',
].join('\n- ')

/**
 * POST /api/borrador — genera con Gemini el texto de un correo.
 *
 * Body: `{ tipo: 'postulacion', ofertaId }`
 *   o   `{ tipo: 'respuesta', actualizacionId }`
 * Opcional en ambos: `instrucciones` para matizar el tono o añadir un detalle.
 *
 * Devuelve el borrador para que lo revises: no envía nada.
 */
export default protegido(async (req) => {
  if (req.method !== 'POST') return metodoNoPermitido(['POST'])

  const cuerpo = await leerJson(req)
  if (!cuerpo) return fail(400, 'Cuerpo JSON inválido')

  const perfil = await leerPerfil()
  const instrucciones =
    typeof cuerpo.instrucciones === 'string' && cuerpo.instrucciones.trim()
      ? `\nInstrucciones adicionales del candidato: ${cuerpo.instrucciones.trim()}`
      : ''

  let prompt: string

  if (cuerpo.tipo === 'postulacion') {
    const ofertaId = typeof cuerpo.ofertaId === 'string' ? cuerpo.ofertaId : ''
    const oferta = ofertaId ? await obtenerOferta(ofertaId) : null
    if (!oferta) return fail(404, `No existe la oferta ${ofertaId}`)

    prompt = [
      'Redacta un correo de postulación a una oferta de empleo.',
      `- ${REGLAS}`,
      '- Menciona el puesto y la empresa de forma natural en el asunto y en el cuerpo.',
      '- Indica que el CV va adjunto.',
      '',
      '--- OFERTA ---',
      `Puesto: ${oferta.puesto}`,
      `Empresa: ${oferta.empresa}`,
      `Ubicación: ${oferta.ubicacion ?? 'no especificada'}`,
      `Portal: ${oferta.fuente}`,
      '',
      '--- PERFIL DEL CANDIDATO ---',
      perfilComoTexto(perfil),
      instrucciones,
    ].join('\n')
  } else if (cuerpo.tipo === 'respuesta') {
    const actualizacionId =
      typeof cuerpo.actualizacionId === 'string' ? cuerpo.actualizacionId : ''
    const actualizacion = actualizacionId ? await obtenerActualizacion(actualizacionId) : null
    if (!actualizacion) return fail(404, `No existe la actualización ${actualizacionId}`)

    prompt = [
      'Redacta la respuesta a este correo de un reclutador.',
      `- ${REGLAS}`,
      '- Responde una por una TODAS las preguntas que haga el correo.',
      '- Si piden disponibilidad para entrevista, ofrece flexibilidad horaria.',
      `- El asunto debe ser "Re: ${actualizacion.asunto}" salvo que no tenga sentido.`,
      '',
      '--- CORREO RECIBIDO ---',
      `De: ${actualizacion.remitente}`,
      `Empresa: ${actualizacion.empresa}`,
      `Asunto: ${actualizacion.asunto}`,
      '',
      actualizacion.extracto,
      '',
      '--- PERFIL DEL CANDIDATO ---',
      perfilComoTexto(perfil),
      instrucciones,
    ].join('\n')
  } else {
    return fail(400, "El campo 'tipo' debe ser 'postulacion' o 'respuesta'")
  }

  return ok(await generarJson<BorradorRespuesta>(prompt, ESQUEMA_BORRADOR))
})

export const config: Config = { path: '/api/borrador' }
