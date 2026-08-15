/**
 * Sincronización con Gmail: lee los correos recientes, separa alertas de
 * ofertas de las actualizaciones de postulación, y guarda lo nuevo.
 *
 * Es idempotente: se puede ejecutar tantas veces como haga falta, porque la
 * deduplicación ocurre en `store.ts` por el `id` de cada registro.
 */

import type { Oferta, ResultadoSync } from '../../shared/types'
import { opcional } from './env'
import { listarMensajes, obtenerHilo, obtenerMensaje, type MensajeGmail } from './gmail'
import {
  clasificar,
  construirActualizacion,
  extraerOfertas,
  type PosicionEnHilo,
} from './parsers'
import { agregarActualizaciones, agregarOfertas, guardarUltimaSync } from './store'

/**
 * Búsqueda por defecto: portales de empleo + asuntos típicos de RRHH.
 *
 * `-in:sent -in:draft` es imprescindible: las postulaciones que envía la propia
 * app llevan asunto de postulación, así que sin excluirlas volverían a entrar
 * como si fueran correos recibidos pendientes de responder.
 */
const CONSULTA_POR_DEFECTO = [
  '(from:linkedin.com OR from:computrabajo.com OR from:bumeran.com OR from:indeed.com',
  'OR subject:(postulación OR postulacion OR candidatura OR entrevista OR vacante OR "proceso de selección"))',
  '-in:sent -in:draft -in:chat',
  'newer_than:14d',
].join(' ')

/**
 * Etiquetas que descartan un mensaje pase lo que pase.
 *
 * Duplica a propósito lo que ya filtra `CONSULTA_POR_DEFECTO`: `GMAIL_QUERY`
 * puede sobrescribir la búsqueda entera desde las variables de entorno, y
 * olvidarse ahí del `-in:sent` es fácil. Esto es la red de seguridad.
 */
const ETIQUETAS_EXCLUIDAS = ['SENT', 'DRAFT', 'CHAT', 'SPAM', 'TRASH']

const esCorreoPropio = (mensaje: MensajeGmail): boolean =>
  (mensaje.labelIds ?? []).some((etiqueta) => ETIQUETAS_EXCLUIDAS.includes(etiqueta))

/**
 * Sitúa un correo dentro de su conversación preguntando por el hilo entero.
 *
 * Un correo tuyo ANTERIOR en el hilo significa que esto es una respuesta de
 * verdad a algo que mandaste; uno POSTERIOR, que ya lo contestaste (aunque lo
 * hicieras desde Gmail y no desde la app).
 *
 * Si la consulta del hilo falla no se interrumpe la sincronización: se asume lo
 * conservador —ni respuesta ni respondida— y el correo aparece igualmente.
 */
async function posicionEnHilo(mensaje: MensajeGmail): Promise<PosicionEnHilo> {
  const fecha = Number(mensaje.internalDate ?? 0) || 0

  try {
    const hilo = await obtenerHilo(mensaje.threadId)
    const mios = hilo.filter((m) => m.labelIds.includes('SENT'))

    return {
      esRespuesta: mios.some((m) => m.fecha < fecha),
      respondida: mios.some((m) => m.fecha > fecha),
    }
  } catch (error) {
    console.error(`[sync] no se pudo leer el hilo ${mensaje.threadId}:`, error)
    return { esRespuesta: false, respondida: false }
  }
}

/** Tope de correos por sincronización: cada alerta cuesta una llamada a Gemini. */
const MAXIMO_POR_DEFECTO = 25

export async function sincronizar(): Promise<ResultadoSync> {
  const consulta = opcional('GMAIL_QUERY') ?? CONSULTA_POR_DEFECTO
  const maximo = Number(opcional('SYNC_MAX_CORREOS') ?? MAXIMO_POR_DEFECTO)

  const ids = await listarMensajes(consulta, maximo)

  const ofertas: Oferta[] = []
  const actualizaciones = []
  let omitidos = 0

  for (const id of ids) {
    const mensaje = await obtenerMensaje(id)

    if (esCorreoPropio(mensaje)) {
      omitidos++
      continue
    }

    const { tipo, fuente } = clasificar(mensaje)

    if (tipo === 'alerta') {
      try {
        ofertas.push(...(await extraerOfertas(mensaje, fuente)))
      } catch (error) {
        // Una alerta que Gemini no supo parsear no debe tumbar la sincronización
        // entera: registramos y seguimos con el resto de correos.
        console.error(`[sync] no se pudo extraer ofertas del mensaje ${id}:`, error)
      }
    } else {
      actualizaciones.push(construirActualizacion(mensaje, await posicionEnHilo(mensaje)))
    }
  }

  if (omitidos > 0) {
    console.log(`[sync] ${omitidos} mensajes omitidos por ser enviados/borradores`)
  }

  const resultado: ResultadoSync = {
    revisados: ids.length - omitidos,
    ofertasNuevas: await agregarOfertas(ofertas),
    actualizacionesNuevas: await agregarActualizaciones(actualizaciones),
    fecha: new Date().toISOString(),
  }

  await guardarUltimaSync(resultado)
  return resultado
}
