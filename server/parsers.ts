/**
 * Clasificación y extracción de datos de los correos de Gmail.
 *
 * Los correos de alerta se parsean con un modelo de IA (OpenRouter) en vez de con expresiones
 * regulares: LinkedIn y Computrabajo cambian su maquetado con frecuencia y
 * cualquier regex sobre su HTML se rompe a las pocas semanas.
 */

import { createHash } from 'node:crypto'
import type { Actualizacion, FuenteOferta, Oferta } from '../shared/types.js'
import { generarJson, type EsquemaJson, type OpcionesIA } from './ia.js'
import {
  cabecera,
  cuerpoTexto,
  enlacesConTexto,
  extraerCorreo,
  type EnlaceCorreo,
  type MensajeGmail,
} from './gmail.js'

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

const ESQUEMA_OFERTAS: EsquemaJson = {
  type: 'object',
  properties: {
    ofertas: {
      type: 'array',
      description: 'Cada empleo distinto mencionado en el correo',
      items: {
        type: 'object',
        properties: {
          puesto: { type: 'string', description: 'Título del puesto' },
          empresa: { type: 'string', description: 'Nombre de la empresa que contrata' },
          ubicacion: {
            type: 'string',
            description: 'Ciudad y región/país tal como aparecen (p. ej. "Trujillo, La Libertad"). Vacío si no aparece',
          },
          modalidad: {
            type: 'string',
            description: '"Remoto", "Híbrido" o "Presencial" si el aviso lo dice; vacío si no',
          },
          salario: { type: 'string', description: 'Sueldo tal como lo anuncia; vacío si no aparece' },
          jornada: {
            type: 'string',
            description: 'Tipo de contrato o jornada (tiempo completo, medio tiempo, prácticas…); vacío si no aparece',
          },
          resumen: {
            type: 'string',
            description: 'Máximo 20 palabras con lo esencial que dice el correo de este empleo (área, requisitos clave). Vacío si el correo no da detalles',
          },
          enlace: {
            type: 'integer',
            description: 'Número [n] del enlace que abre esta oferta, o 0 si ninguno',
          },
        },
        // El modo estricto exige listar todos los campos: los opcionales
        // llegan como cadena vacía (o 0) y se descartan más abajo.
        required: ['puesto', 'empresa', 'ubicacion', 'modalidad', 'salario', 'jornada', 'resumen', 'enlace'],
        additionalProperties: false,
      },
    },
  },
  required: ['ofertas'],
  additionalProperties: false,
}

interface OfertaExtraida {
  puesto: string
  empresa: string
  ubicacion?: string
  modalidad?: string
  salario?: string
  jornada?: string
  resumen?: string
  enlace?: number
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

/** Enlaces que nunca llevan a una oferta. */
const ENLACE_IRRELEVANTE =
  /unsubscribe|desuscrib|darse de baja|preferenc|privacy|privacidad|\/help|ayuda|settings|configuraci|terminos|terms|facebook\.com|twitter\.com|instagram\.com|youtube\.com|tiktok\.com|apps\.apple|play\.google/i

/** Se queda con los enlaces que pueden ser de ofertas, sin repetir URL. */
function enlacesUtiles(enlaces: EnlaceCorreo[]): EnlaceCorreo[] {
  const vistos = new Set<string>()
  return enlaces
    .filter((e) => !ENLACE_IRRELEVANTE.test(`${e.url} ${e.texto}`))
    .filter((e) => {
      if (vistos.has(e.url)) return false
      vistos.add(e.url)
      return true
    })
    .slice(0, 80)
}

const dominio = (url: string): string => {
  try {
    return new URL(url).hostname
  } catch {
    return 'enlace'
  }
}

const normalizarTexto = (texto: string): string =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/**
 * URL de una oferta: la que eligió el modelo si su texto encaja con el puesto,
 * o si no, la del enlace cuyo texto contiene el título del puesto.
 */
function urlDeLaOferta(oferta: OfertaExtraida, enlaces: EnlaceCorreo[]): string | undefined {
  const puesto = normalizarTexto(oferta.puesto ?? '')
  const encaja = (e: EnlaceCorreo) => {
    const texto = normalizarTexto(e.texto)
    return texto.length > 3 && puesto.length > 0 && (texto.includes(puesto) || puesto.includes(texto))
  }

  const indice = typeof oferta.enlace === 'number' ? oferta.enlace : 0
  const elegido = indice >= 1 ? enlaces[indice - 1] : undefined
  // Si el enlace elegido no tiene texto útil (botón «Ver empleo», imagen) se
  // acepta; si su texto es el de OTRO puesto que sí tiene enlace, el modelo se
  // confundió y se busca el correcto por el texto.
  if (elegido && (encaja(elegido) || !enlaces.some(encaja))) return elegido.url
  return enlaces.find(encaja)?.url
}

/**
 * Extrae las ofertas contenidas en un correo de alerta.
 *
 * Un solo correo de LinkedIn suele traer entre 5 y 25 empleos.
 */
export async function extraerOfertas(
  mensaje: MensajeGmail,
  fuente: FuenteOferta,
  opcionesIA?: OpcionesIA,
): Promise<Oferta[]> {
  const texto = cuerpoTexto(mensaje).slice(0, 20_000)
  if (texto.trim().length < 40) return []

  // Los enlaces van numerados y con su texto visible: así el modelo solo tiene
  // que elegir un número. Copiar URLs de seguimiento de 300 caracteres es
  // justo lo que los modelos hacen mal (las cortan o las mezclan).
  const enlaces = enlacesUtiles(enlacesConTexto(mensaje))

  const prompt = [
    'Extrae las ofertas de empleo de este correo de alerta laboral.',
    'Reglas:',
    '- Una entrada por empleo distinto. No inventes datos: si un campo no aparece, déjalo vacío.',
    '- "empresa" es quien contrata, nunca el portal (LinkedIn, Computrabajo...).',
    '- Ignora publicidad, cursos, artículos y pies de página.',
    '- Copia la ciudad, la modalidad, el sueldo y la jornada SOLO si aparecen junto a ese empleo; no los deduzcas.',
    '- En "enlace" pon el número [n] del enlace que abre ESE empleo (normalmente su texto es el título del puesto). Si no lo identificas con seguridad, pon 0.',
    '',
    `Portal de origen: ${fuente}`,
    '',
    '--- ENLACES DEL CORREO ---',
    enlaces.map((e, i) => `[${i + 1}] ${e.texto || '(sin texto)'} → ${dominio(e.url)}`).join('\n') ||
      '(ninguno)',
    '',
    '--- TEXTO DEL CORREO ---',
    texto,
  ].join('\n')

  const { ofertas } = await generarJson<{ ofertas: OfertaExtraida[] }>(
    prompt,
    ESQUEMA_OFERTAS,
    'ofertas',
    opcionesIA,
  )

  const fechaDeteccion = fechaDelMensaje(mensaje)

  return ofertas
    .filter((oferta) => oferta.puesto?.trim() && oferta.empresa?.trim())
    .map((oferta) => {
      const puesto = oferta.puesto.trim()
      const empresa = oferta.empresa.trim()
      const url = urlDeLaOferta(oferta, enlaces)

      return {
        id: claveOferta(empresa, puesto, url),
        fuente,
        puesto,
        empresa,
        ubicacion: oferta.ubicacion?.trim() || undefined,
        modalidad: oferta.modalidad?.trim() || undefined,
        salario: oferta.salario?.trim() || undefined,
        jornada: oferta.jornada?.trim() || undefined,
        resumen: oferta.resumen?.trim() || undefined,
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

/**
 * Marcas donde acaba el mensaje de verdad y empieza el relleno: el hilo citado
 * de correos anteriores y los pies de página automáticos.
 */
const FIN_DEL_MENSAJE = [
  // Hilo citado.
  /^\s*>/m,
  /\bEl\s.{0,60}\bescribi[oó]:/i,
  /\bOn\s.{0,60}\bwrote:/i,
  /-{2,}\s*(Mensaje original|Original Message|Forwarded message)/i,
  /_{10,}/,
  // Separador de firma (RFC 3676): una línea con solo «--».
  /^\s*--\s*$/m,
  // Pies automáticos.
  /darte\s+de\s+baja/i,
  /cancelar\s+(la\s+)?suscripci[oó]n/i,
  /\bunsubscribe\b/i,
  /no\s+(deseas|quieres|desea|quiere)\s+recibir/i,
  /este\s+(es\s+un\s+)?(correo|mensaje)\s+(es\s+)?autom[aá]tico/i,
  /no\s+respondas?\s+a\s+este\s+(correo|mensaje)/i,
  /pol[ií]tica\s+de\s+privacidad/i,
]

/**
 * Recorta el texto al mensaje real, sin hilo citado ni pie de página.
 *
 * Sin esto la clasificación era ruido puro: los pies de los portales llevan
 * frases como «¿No quieres recibir más correos?», y el hilo citado incluye lo
 * que escribiste tú, así que casi todo acababa pareciendo una pregunta.
 */
export function cuerpoUtil(texto: string): string {
  let corte = texto.length

  for (const marca of FIN_DEL_MENSAJE) {
    const encontrada = texto.search(marca)
    if (encontrada >= 0 && encontrada < corte) corte = encontrada
  }

  return texto.slice(0, corte).trim()
}

/** Pronombres y verbos que delatan que la frase te interpela a ti. */
const TE_INTERPELA =
  /\b(tu|tus|te|ti|usted|tienes|puedes|podr[ií]as|cu[eé]ntanos|ind[ií]canos|conf[ií]rmanos|env[ií]anos|estar[ií]as|cu[aá]l\s+es|cu[aá]ndo|d[oó]nde|qu[eé]\s+(tal|te)|c[oó]mo)\b/i

/**
 * Detecta si el correo pide información al candidato.
 *
 * Antes bastaba con que hubiera un `?` en cualquier parte de los 4000
 * caracteres, y eso lo cumple casi cualquier correo: una URL con `?utm_source`,
 * un «¿Necesitas ayuda?» del pie... Ahora la pregunta tiene que estar en el
 * cuerpo real y además dirigirse a ti.
 */
function pareceTenerPreguntas(texto: string): boolean {
  const util = cuerpoUtil(texto)

  // Frases interrogativas del cuerpo real que además te interpelan.
  for (const frase of util.split(/(?<=[.!?\n])/)) {
    if ((frase.includes('?') || frase.includes('¿')) && TE_INTERPELA.test(frase)) return true
  }

  return /(nos puedes? (indicar|confirmar|enviar)|podr[ií]as? (indicarnos|enviarnos|confirmarnos)|quedamos a la espera de tu|necesitamos que nos|env[ií]anos tu|completa el siguiente)/i.test(
    util,
  )
}

/**
 * Dónde encaja el correo dentro de su conversación de Gmail.
 *
 * Se calcula mirando el hilo entero (ver `posicionEnHilo` en `sync.ts`), no el
 * texto: es la única forma fiable de distinguir una respuesta de verdad de un
 * envío automático que casualmente menciona una entrevista.
 */
export interface PosicionEnHilo {
  /** El hilo tiene un correo tuyo ANTERIOR: esto es una respuesta a lo tuyo. */
  esRespuesta: boolean
  /** El hilo tiene un correo tuyo POSTERIOR: ya la contestaste. */
  respondida: boolean
  /** Lo escribiste tú. Nunca debería llegar a la bandeja de actualizaciones. */
  esPropio?: boolean
}

/** Convierte un correo de RRHH en una actualización de postulación. */
export function construirActualizacion(
  mensaje: MensajeGmail,
  posicion: PosicionEnHilo = { esRespuesta: false, respondida: false },
): Actualizacion {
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
    respondida: posicion.respondida,
    esRespuesta: posicion.esRespuesta,
    enBandeja: (mensaje.labelIds ?? []).includes('INBOX'),
  }
}
