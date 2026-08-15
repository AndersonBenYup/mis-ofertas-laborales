/**
 * Clasificación y extracción de datos de los correos de Gmail.
 *
 * Los correos de alerta se parsean con Gemini en vez de con expresiones
 * regulares: LinkedIn y Computrabajo cambian su maquetado con frecuencia y
 * cualquier regex sobre su HTML se rompe a las pocas semanas.
 */

import { createHash } from 'node:crypto'
import type { Actualizacion, FuenteOferta, Oferta } from '../../shared/types'
import { generarJson, type EsquemaGemini } from './gemini'
import {
  cabecera,
  cuerpoTexto,
  enlacesDelMensaje,
  extraerCorreo,
  type MensajeGmail,
} from './gmail'

/* -------------------------------------------------------------------------- */
/*                              Clasificación                                 */
/* -------------------------------------------------------------------------- */

/** Remitentes conocidos de alertas de empleo, por fragmento de dirección. */
const REMITENTES_ALERTA: { patron: string; fuente: FuenteOferta }[] = [
  { patron: 'linkedin.com', fuente: 'LinkedIn' },
  { patron: 'computrabajo.com', fuente: 'Computrabajo' },
  { patron: 'bumeran.com', fuente: 'Bumeran' },
  { patron: 'indeed.com', fuente: 'Indeed' },
]

export type TipoCorreo = 'alerta' | 'estado'

/**
 * Direcciones desde las que los portales mandan sus alertas.
 * LinkedIn usa `jobs-*` y `jobalerts-*`; los portales hispanos, variantes de
 * «alertas», «empleos» u «ofertas».
 */
const REMITENTE_DE_ALERTA = /jobs?-|jobalerts?-|alerta|empleos|ofertas|vacantes/i

/**
 * Asuntos típicos de una alerta de empleo.
 *
 * Hace falta además del remitente porque Computrabajo y Bumeran mandan las
 * alertas desde `no-reply@…`, que no delata nada. Sin esta comprobación sus
 * correos caían en «actualizaciones» y sus ofertas no se extraían nunca.
 */
const PUESTOS = '(?:ofertas?|empleos?|vacantes?|trabajos?|avisos?|puestos?)'

const ASUNTO_DE_ALERTA = new RegExp(
  [
    // «nuevas ofertas» y también «avisos nuevos», que es como lo dice Bumeran.
    `nuev[oa]s?\\s+${PUESTOS}`,
    `${PUESTOS}\\s+nuev[oa]s?`,
    `${PUESTOS}\\s+(?:para ti|para vos|que te|recomendad)`,
    `\\d+\\s+${PUESTOS}`,
    'coinciden?\\s+con\\s+tu',
    'te\\s+(?:pueden|podrían)\\s+interesar',
    'recomendad[oa]s?\\s+para\\s+(?:ti|vos)',
    'búsqueda\\s+guardada',
    'job\\s+alert',
  ].join('|'),
  'i',
)

/**
 * Decide si un correo es una alerta de ofertas o una actualización sobre una
 * postulación existente.
 *
 * Solo los portales conocidos pueden producir alertas; cualquier correo de otro
 * dominio es, por definición, una persona escribiéndote, y eso es una
 * actualización.
 */
export function clasificar(mensaje: MensajeGmail): {
  tipo: TipoCorreo
  fuente: FuenteOferta
} {
  const remitente = extraerCorreo(cabecera(mensaje, 'From'))
  const coincidencia = REMITENTES_ALERTA.find(({ patron }) => remitente.includes(patron))

  if (!coincidencia) return { tipo: 'estado', fuente: 'otro' }

  // Un correo del portal puede ser una alerta ("nuevos empleos para ti") o un
  // aviso sobre tu candidatura ("una empresa vio tu perfil"). Se mira primero
  // la dirección y, si no delata nada, el asunto.
  const asunto = cabecera(mensaje, 'Subject')
  const esAlerta = REMITENTE_DE_ALERTA.test(remitente) || ASUNTO_DE_ALERTA.test(asunto)

  return { tipo: esAlerta ? 'alerta' : 'estado', fuente: coincidencia.fuente }
}

/* -------------------------------------------------------------------------- */
/*                          Extracción de ofertas                             */
/* -------------------------------------------------------------------------- */

const ESQUEMA_OFERTAS: EsquemaGemini = {
  type: 'OBJECT',
  properties: {
    ofertas: {
      type: 'ARRAY',
      description: 'Cada empleo distinto mencionado en el correo',
      items: {
        type: 'OBJECT',
        properties: {
          puesto: { type: 'STRING', description: 'Título del puesto' },
          empresa: { type: 'STRING', description: 'Nombre de la empresa que contrata' },
          ubicacion: { type: 'STRING', description: 'Ciudad o "Remoto". Vacío si no aparece' },
          url: { type: 'STRING', description: 'URL de la oferta. Vacío si no aparece' },
        },
        required: ['puesto', 'empresa'],
      },
    },
  },
  required: ['ofertas'],
}

interface OfertaExtraida {
  puesto: string
  empresa: string
  ubicacion?: string
  url?: string
}

/** Genera un ID estable para deduplicar entre sincronizaciones. */
function claveOferta(empresa: string, puesto: string, url?: string): string {
  // La URL es el identificador más fiable, pero trae parámetros de tracking que
  // cambian en cada correo; nos quedamos solo con origen + ruta.
  let base: string
  if (url) {
    try {
      const parseada = new URL(url)
      base = `${parseada.origin}${parseada.pathname}`
    } catch {
      base = url
    }
  } else {
    base = `${empresa}|${puesto}`
  }
  return createHash('sha1').update(base.toLowerCase()).digest('hex').slice(0, 16)
}

/**
 * Extrae las ofertas contenidas en un correo de alerta.
 *
 * Un solo correo de LinkedIn suele traer entre 5 y 25 empleos.
 */
export async function extraerOfertas(
  mensaje: MensajeGmail,
  fuente: FuenteOferta,
): Promise<Oferta[]> {
  const texto = cuerpoTexto(mensaje).slice(0, 20_000)
  if (texto.trim().length < 40) return []

  // Le pasamos los enlaces por separado: en el texto plano se pierden, y son
  // lo que permite deduplicar de forma fiable.
  const enlaces = enlacesDelMensaje(mensaje)
    .filter((enlace) => /\/jobs?\/|\/oferta|\/empleo|\/vacante|viewjob/i.test(enlace))
    .slice(0, 40)

  const prompt = [
    'Extrae las ofertas de empleo de este correo de alerta laboral.',
    'Reglas:',
    '- Una entrada por empleo distinto. No inventes datos: si un campo no aparece, déjalo vacío.',
    '- "empresa" es quien contrata, nunca el portal (LinkedIn, Computrabajo...).',
    '- Ignora publicidad, cursos, artículos y pies de página.',
    '- Asocia a cada empleo su URL de la lista de enlaces si puedes identificarla.',
    '',
    `Portal de origen: ${fuente}`,
    '',
    '--- ENLACES DEL CORREO ---',
    enlaces.join('\n') || '(ninguno)',
    '',
    '--- TEXTO DEL CORREO ---',
    texto,
  ].join('\n')

  const { ofertas } = await generarJson<{ ofertas: OfertaExtraida[] }>(prompt, ESQUEMA_OFERTAS)

  const fechaDeteccion = fechaDelMensaje(mensaje)

  return ofertas
    .filter((oferta) => oferta.puesto?.trim() && oferta.empresa?.trim())
    .map((oferta) => {
      const puesto = oferta.puesto.trim()
      const empresa = oferta.empresa.trim()
      const url = oferta.url?.trim() || undefined

      return {
        id: claveOferta(empresa, puesto, url),
        fuente,
        puesto,
        empresa,
        ubicacion: oferta.ubicacion?.trim() || undefined,
        url,
        fechaDeteccion,
        estado: 'nueva' as const,
        mensajeId: mensaje.id,
      }
    })
}

/* -------------------------------------------------------------------------- */
/*                     Actualizaciones de postulación                         */
/* -------------------------------------------------------------------------- */

/** Fecha del mensaje en ISO 8601, a partir de `internalDate` o la cabecera. */
function fechaDelMensaje(mensaje: MensajeGmail): string {
  if (mensaje.internalDate) {
    const milisegundos = Number(mensaje.internalDate)
    if (Number.isFinite(milisegundos)) return new Date(milisegundos).toISOString()
  }

  const fecha = Date.parse(cabecera(mensaje, 'Date'))
  return Number.isNaN(fecha) ? new Date().toISOString() : new Date(fecha).toISOString()
}

/**
 * Adivina el nombre de la empresa a partir del dominio del remitente.
 * `talento@acme-peru.com` → `Acme Peru`.
 */
function empresaDesdeRemitente(remitente: string, correo: string): string {
  const nombreVisible = remitente.replace(/<[^>]*>/, '').replace(/"/g, '').trim()
  const dominio = correo.split('@')[1] ?? ''
  const generico = /^(gmail|hotmail|outlook|yahoo|icloud|proton)\./i.test(dominio)

  // Si el nombre visible parece el de una persona o está vacío, el dominio es
  // mejor pista para saber de qué empresa se trata.
  if (!generico && dominio) {
    const raiz = dominio.split('.')[0]
    if (raiz && raiz.length > 2 && !/^(mail|no-?reply|info|contacto)$/i.test(raiz)) {
      return raiz
        .split(/[-_]/)
        .map((parte) => parte.charAt(0).toUpperCase() + parte.slice(1))
        .join(' ')
    }
  }

  return nombreVisible || dominio || 'Desconocida'
}

/** Detecta si el correo pide información al candidato. */
function pareceTenerPreguntas(texto: string): boolean {
  if (texto.includes('?') || texto.includes('¿')) return true
  return /(nos puedes? (indicar|confirmar|enviar)|podrías? (indicarnos|enviarnos|confirmarnos)|quedamos a la espera de tu|necesitamos que nos|adjunta|completa el siguiente)/i.test(
    texto,
  )
}

/** Convierte un correo de RRHH en una actualización de postulación. */
export function construirActualizacion(mensaje: MensajeGmail): Actualizacion {
  const remitente = cabecera(mensaje, 'From')
  const correoRemitente = extraerCorreo(remitente)
  const extracto = cuerpoTexto(mensaje).slice(0, 4000)

  return {
    id: mensaje.id,
    mensajeId: mensaje.id,
    hiloId: mensaje.threadId,
    empresa: empresaDesdeRemitente(remitente, correoRemitente),
    asunto: cabecera(mensaje, 'Subject') || '(sin asunto)',
    remitente,
    correoRemitente,
    fecha: fechaDelMensaje(mensaje),
    extracto,
    tienePreguntas: pareceTenerPreguntas(extracto),
    respondida: false,
  }
}
