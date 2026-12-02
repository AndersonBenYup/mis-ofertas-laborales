/**
 * Las tres operaciones de IA de la preparación de una postulación:
 * adaptar el CV a la oferta, responder las preguntas que pide, y convertir el
 * CV adaptado en el PDF que se adjunta.
 */

import type { CVEstructurado, Oferta, Pregunta, Preparacion } from '../shared/types.js'
import type { ArchivoCV } from './cv.js'
import { cvComoTexto, leerCVBase, sanearCVAdaptado } from './cv-base.js'
import { generarJson, type EsquemaJson } from './ia.js'
import { generarPdfCV } from './pdf-cv.js'
import { leerPerfil, perfilComoTexto } from './perfil.js'

/** Lo mismo que se exige a los borradores de correo: nada inventado. */
const NO_INVENTAR = [
  'NUNCA inventes experiencia, empresas, puestos, fechas, estudios, certificaciones, cifras ni tecnologías que no estén en el CV.',
  'Si la oferta pide algo que el candidato no tiene, no lo afirmes: como mucho, muestra disposición a aprenderlo.',
].join('\n- ')

/** Descripción de la oferta para el prompt, con lo que se sepa de ella. */
function contextoOferta(oferta: Oferta, preparacion: Preparacion): string {
  return [
    `Puesto: ${oferta.puesto}`,
    `Empresa: ${oferta.empresa}`,
    `Ubicación: ${oferta.ubicacion ?? 'no especificada'}`,
    `Portal: ${oferta.fuente}`,
    '',
    preparacion.descripcion.trim()
      ? preparacion.descripcion.trim().slice(0, 10_000)
      : '(No hay descripción completa: adapta solo según el puesto y la empresa.)',
  ].join('\n')
}

/* -------------------------------------------------------------------------- */
/*                                Adaptar el CV                               */
/* -------------------------------------------------------------------------- */

const ESQUEMA_ITEM: EsquemaJson = {
  type: 'object',
  properties: {
    titulo: { type: 'string', description: 'Copiado EXACTO del CV original' },
    organizacion: { type: 'string', description: 'Copiado EXACTO del CV original, o vacío' },
    descripcion: { type: 'string', description: 'Reescrita para la oferta, o vacía si no tenía' },
    vinietas: { type: 'array', items: { type: 'string' } },
  },
  required: ['titulo', 'organizacion', 'descripcion', 'vinietas'],
  additionalProperties: false,
}

const ESQUEMA_CV: EsquemaJson = {
  type: 'object',
  properties: {
    resumen: { type: 'string', description: 'Perfil profesional reescrito para la oferta' },
    secciones: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          clave: {
            type: 'string',
            enum: ['experiencia', 'proyectos', 'logros', 'educacion', 'formacion'],
          },
          items: { type: 'array', items: ESQUEMA_ITEM },
        },
        required: ['clave', 'items'],
        additionalProperties: false,
      },
    },
    habilidades: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          categoria: { type: 'string' },
          items: { type: 'string', description: 'Lista separada por comas' },
        },
        required: ['categoria', 'items'],
        additionalProperties: false,
      },
    },
  },
  required: ['resumen', 'secciones', 'habilidades'],
  additionalProperties: false,
}

/**
 * Adapta el CV base a la oferta.
 *
 * Lo que devuelve la IA pasa siempre por `sanearCVAdaptado`, que descarta
 * cualquier dato que no esté en el CV base.
 */
export async function adaptarCV(
  oferta: Oferta,
  preparacion: Preparacion,
  instrucciones?: string,
): Promise<CVEstructurado> {
  const base = await leerCVBase()

  const prompt = [
    'Eres un reclutador experto en CVs de tecnología en Perú. Adapta el CV del candidato a esta oferta para que pase los filtros ATS y convenza al reclutador.',
    '',
    'Qué puedes hacer:',
    '- Reescribir el "resumen" (máximo 90 palabras) orientándolo al puesto, usando las palabras clave de la oferta que el candidato SÍ cumple.',
    '- Reordenar los ítems de cada sección poniendo primero los más relevantes para la oferta.',
    '- Quitar de "proyectos", "logros" y "formacion" lo que no aporte nada a esta oferta (nunca quites experiencia ni educación).',
    '- Reescribir descripciones y viñetas para resaltar lo relevante, con verbos de acción, sin alargarlas y sin añadir viñetas nuevas.',
    '- Reordenar las habilidades de cada categoría poniendo primero las que pide la oferta.',
    '',
    'Reglas estrictas:',
    `- ${NO_INVENTAR}`,
    '- Copia "titulo" y "organizacion" de cada ítem EXACTAMENTE como aparecen en el CV original (sirven para identificarlo).',
    '- En habilidades usa solo tecnologías que ya aparecen en el CV original y los mismos nombres de categoría.',
    '- Escribe en español, en primera persona implícita (sin "yo"), tono profesional.',
    instrucciones?.trim() ? `\nIndicaciones del candidato: ${instrucciones.trim()}` : '',
    '',
    '--- OFERTA ---',
    contextoOferta(oferta, preparacion),
    '',
    '--- CV ORIGINAL ---',
    cvComoTexto(base),
  ].join('\n')

  // Dos intentos de hasta 2 minutos caben en los 300 s de la función.
  const propuesta = await generarJson<unknown>(prompt, ESQUEMA_CV, 'cv_adaptado', {
    tiempoMaximoMs: 120_000,
  })
  return sanearCVAdaptado(base, propuesta)
}

/* -------------------------------------------------------------------------- */
/*                           Responder las preguntas                          */
/* -------------------------------------------------------------------------- */

const ESQUEMA_RESPUESTAS: EsquemaJson = {
  type: 'object',
  properties: {
    respuestas: {
      type: 'array',
      description: 'Una respuesta por pregunta, en el mismo orden',
      items: { type: 'string' },
    },
  },
  required: ['respuestas'],
  additionalProperties: false,
}

/** Redacta una respuesta para cada pregunta o paso que pide la oferta. */
export async function responderPreguntas(
  oferta: Oferta,
  preparacion: Preparacion,
  preguntas: string[],
  instrucciones?: string,
): Promise<Pregunta[]> {
  const [perfil, base] = await Promise.all([leerPerfil(), leerCVBase()])
  const cv = preparacion.cv ?? base

  const prompt = [
    'Eres el candidato y estás completando el formulario de postulación de esta oferta. Responde cada pregunta como la respondería él.',
    '',
    'Reglas:',
    `- ${NO_INVENTAR}`,
    '- Responde en español de Perú, en primera persona, con tono profesional y cercano.',
    '- Sé concreto: entre 1 y 4 frases por respuesta, salvo que la pregunta pida más detalle.',
    '- Si la pregunta es de sí/no, de número o de opción (años de experiencia, disponibilidad, pretensión salarial), responde directo con el dato del perfil y una frase breve.',
    '- Si el dato no está en el perfil ni en el CV, escribe una respuesta honesta y deja entre [corchetes] lo que el candidato debe completar.',
    '- Devuelve exactamente una respuesta por pregunta, en el mismo orden.',
    instrucciones?.trim() ? `\nIndicaciones del candidato: ${instrucciones.trim()}` : '',
    '',
    '--- OFERTA ---',
    contextoOferta(oferta, preparacion),
    '',
    '--- PERFIL DEL CANDIDATO ---',
    perfilComoTexto(perfil),
    '',
    '--- CV ---',
    cvComoTexto(cv),
    '',
    '--- PREGUNTAS ---',
    ...preguntas.map((pregunta, indice) => `${indice + 1}. ${pregunta}`),
  ].join('\n')

  const { respuestas } = await generarJson<{ respuestas: unknown }>(
    prompt,
    ESQUEMA_RESPUESTAS,
    'respuestas',
    { tiempoMaximoMs: 120_000 },
  )
  const lista = Array.isArray(respuestas) ? respuestas : []

  return preguntas.map((pregunta, indice) => ({
    pregunta,
    respuesta: typeof lista[indice] === 'string' ? (lista[indice] as string).trim() : '',
  }))
}

/* -------------------------------------------------------------------------- */
/*                                El PDF adjunto                              */
/* -------------------------------------------------------------------------- */

/** Quita tildes y símbolos para un nombre de archivo que viaje bien por correo. */
const paraNombreDeArchivo = (texto: string): string =>
  texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)

/** Genera el PDF del CV adaptado de una oferta, listo para adjuntar. */
export async function archivoCVAdaptado(
  oferta: Oferta,
  preparacion: Preparacion,
): Promise<ArchivoCV> {
  if (!preparacion.cv) {
    throw new Error('Esta oferta aún no tiene un CV adaptado: adáptalo antes de enviarlo.')
  }
  const contenido = await generarPdfCV(preparacion.cv)
  const nombre = `CV-${paraNombreDeArchivo(preparacion.cv.nombre)}-${paraNombreDeArchivo(oferta.empresa) || 'oferta'}.pdf`
  return { nombre, contenido: Buffer.from(contenido), mimeType: 'application/pdf' }
}
