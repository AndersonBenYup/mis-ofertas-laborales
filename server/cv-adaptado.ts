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
    vinietas: {
      type: 'array',
      description: 'TODAS las viñetas del ítem, en el orden más relevante para la oferta',
      items: {
        type: 'object',
        properties: {
          n: { type: 'integer', description: 'Número [n] de la viñeta original' },
          texto: { type: 'string', description: 'La viñeta reescrita' },
        },
        required: ['n', 'texto'],
        additionalProperties: false,
      },
    },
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
    'Tu trabajo es REORGANIZAR y REDACTAR, NUNCA recortar. Todo el contenido del CV se conserva.',
    '',
    'Qué puedes hacer:',
    '- Reescribir el "resumen" (máximo 90 palabras) orientándolo al puesto, usando las palabras clave de la oferta que el candidato SÍ cumple.',
    '- Reordenar los ítems de cada sección poniendo primero los más relevantes para la oferta.',
    '- Reordenar las viñetas de cada ítem y reescribirlas para destacar lo que pide la oferta, con verbos de acción.',
    '- Reordenar las habilidades de cada categoría poniendo primero las que pide la oferta.',
    '',
    'Reglas estrictas:',
    `- ${NO_INVENTAR}`,
    '- Devuelve TODAS las secciones con TODOS sus ítems, y cada ítem con TODAS sus viñetas. No elimines nada: ni proyectos, ni hackatones, ni cursos, ni viñetas.',
    '- En cada viñeta indica en "n" el número [n] de la viñeta original que reescribes.',
    '- Conserva los datos concretos de cada viñeta (cliente, tecnologías, resultado). Al reescribir, menciona SOLO tecnologías que ya aparecen en esa misma viñeta o ítem del CV original.',
    '- Copia "titulo" y "organizacion" de cada ítem EXACTAMENTE como aparecen en el CV original (sirven para identificarlo).',
    '- En habilidades usa solo tecnologías que ya aparecen en el CV original y los mismos nombres de categoría.',
    '- Escribe en español, en primera persona implícita (sin "yo"), tono profesional.',
    instrucciones?.trim() ? `\nIndicaciones del candidato: ${instrucciones.trim()}` : '',
    '',
    '--- OFERTA ---',
    contextoOferta(oferta, preparacion),
    '',
    '--- CV ORIGINAL (viñetas numeradas [n]) ---',
    cvComoTexto(base, { numerarVinietas: true }),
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
    '- NUNCA inventes experiencia, empresas, puestos, fechas, estudios, certificaciones, cifras ni tecnologías que no estén en el CV o el perfil.',
    '- Habla SOLO de lo que el candidato SÍ tiene. NUNCA menciones carencias ni limitaciones: prohibido "no tengo", "no cuento con", "no he", "aunque mi experiencia es básica" o similares.',
    '- Si piden algo que no aparece tal cual, responde con lo más cercano que SÍ tiene. Ejemplo: "book" o "portafolio" = su web de portafolio, su GitHub y las webs de sus proyectos.',
    '- Si piden links, book, portafolio, repositorio o trabajos realizados, escribe las URLs completas (con https://) de la lista ENLACES DEL CANDIDATO.',
    '- NUNCA hables de "mi CV" o "mi perfil", NUNCA uses [corchetes] ni marcadores y NUNCA dejes notas para completar: la respuesta se envía tal cual.',
    '- Responde en español de Perú, en primera persona, con tono seguro, profesional y cercano.',
    '- Sé concreto: entre 1 y 4 frases por respuesta, salvo que la pregunta pida más detalle.',
    '- Si la pregunta es de sí/no, de número o de opción (años de experiencia, disponibilidad, pretensión salarial, teléfono), responde directo con el dato y, si encaja, una frase breve.',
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
    '--- ENLACES DEL CANDIDATO ---',
    enlacesDelCV(base).join('\n') || '(ninguno)',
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
    respuesta: typeof lista[indice] === 'string' ? limpiarRespuesta(lista[indice] as string) : '',
  }))
}

/** URLs del CV (contacto y proyectos), completas, para responder «envíanos tus links». */
function enlacesDelCV(cv: CVEstructurado): string[] {
  const texto = [
    ...cv.contacto,
    ...cv.secciones.flatMap((s) => s.items.flatMap((i) => [i.detalle ?? '', i.descripcion ?? ''])),
  ].join(' ')
  const encontrados =
    texto.match(/(?:https?:\/\/)?(?:[\w-]+\.)+(?:com|app|io|dev|pe|net|org)(?:\/[\w\-./]*)?/gi) ?? []
  const unicos = new Set(
    encontrados
      // Fuera correos («x@gmail.com» deja «gmail.com») y nombres sin ruta ni subdominio.
      .filter(
        (url) =>
          !texto.includes(`@${url}`) && (url.includes('/') || url.split('.').length > 2),
      )
      .map((url) => (url.startsWith('http') ? url : `https://${url}`).replace(/[.,;]+$/, '')),
  )
  return [...unicos]
}

/** Frases que hablan de carencias, del propio CV o dejan huecos por rellenar. */
const FRASE_PROHIBIDA =
  /[[\]]|\bno (tengo|cuento|poseo|dispongo|he|manejo|domino)\b|\bcarezco\b|\bmi (cv|perfil|curr[ií]culum)\b|\bseg[uú]n (mi|el) (cv|perfil)\b/i

/** Subordinada «aunque / si bien / pero …» que rebaja el nivel del candidato. */
const MATIZ_NEGATIVO =
  /,?\s*\b(aunque|si bien|pero|sin embargo)\b[^.!?]*\b(b[aá]sic[oa]s?|limitad[oa]s?|poc[oa]s?|inicial(es)?|principiante|en aprendizaje|a[uú]n no|todav[ií]a no|no tan)\b[^.!?]*(?=[.!?]|$)/gi

/**
 * Red de seguridad sobre lo que escribe la IA: quita las frases que mencionan
 * lo que el candidato no tiene, hablan del CV o dejan [huecos], aunque el
 * prompt ya lo prohíba (los modelos gratuitos no siempre obedecen).
 */
function limpiarRespuesta(texto: string): string {
  // Se corta solo en el punto seguido de espacio: así «github.com/…» no se parte.
  return texto
    // Coletillas que restan: «…, aunque mi experiencia es básica».
    .replace(MATIZ_NEGATIVO, '')
    .trim()
    .split(/(?<=[.!?])\s+/)
    .filter((frase) => !FRASE_PROHIBIDA.test(frase))
    .join(' ')
    .trim()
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
