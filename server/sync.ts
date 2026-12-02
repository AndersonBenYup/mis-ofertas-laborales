/**
 * Sincronización con Gmail: lee los correos recientes, separa alertas de
 * ofertas de las actualizaciones de postulación, y guarda lo nuevo.
 *
 * Es idempotente: se puede ejecutar tantas veces como haga falta, porque la
 * deduplicación ocurre en `store.ts` por el `id` de cada registro.
 */

import type { FuenteOferta, Oferta, ResultadoSync } from '../shared/types.js'
import { opcional } from './env.js'
import {
  listarMensajes,
  obtenerDireccionPropia,
  obtenerHilo,
  obtenerMensaje,
  type MensajeGmail,
} from './gmail.js'
import {
  clasificar,
  construirActualizacion,
  extraerOfertas,
  type PosicionEnHilo,
} from './parsers.js'
import {
  agregarActualizaciones,
  agregarOfertas,
  alertasYaProcesadas,
  eliminarActualizaciones,
  guardarUltimaSync,
  marcarAlertasProcesadas,
} from './store.js'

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
      esPropio: mios.some((m) => m.id === mensaje.id),
    }
  } catch (error) {
    console.error(`[sync] no se pudo leer el hilo ${mensaje.threadId}:`, error)
    return { esRespuesta: false, respondida: false }
  }
}

/** Tope de correos por sincronización: cada alerta cuesta una llamada a la IA, y los
 * modelos gratuitos permiten unas 50 al día. */
const MAXIMO_POR_DEFECTO = 15

/**
 * Borra de la bandeja las actualizaciones cuyo remitente eres tú.
 *
 * Antes de excluir los enviados, tus propias postulaciones entraban como si
 * fueran correos de RRHH y se quedaron guardadas. No basta con arreglar la
 * clasificación: `tienePreguntas` se calculó al sincronizarlas y quedó grabado
 * en la base de datos, así que seguirían saliendo como «Te preguntan» para siempre.
 *
 * Se hace en cada sincronización, y no una sola vez, porque es barato y así se
 * cura solo cualquier resto que se cuele por otra vía.
 */
async function limpiarCorreosPropios(): Promise<void> {
  try {
    const propia = await obtenerDireccionPropia()
    if (!propia) return

    // Comparación insensible a mayúsculas: hoy `extraerCorreo` ya normaliza,
    // pero los registros viejos no tienen por qué haber pasado por ahí.
    const eliminadas = await eliminarActualizaciones(
      (a) => (a.correoRemitente ?? '').trim().toLowerCase() === propia,
    )
    if (eliminadas > 0) {
      console.log(`[sync] ${eliminadas} actualizaciones borradas por ser correos tuyos`)
    }
  } catch (error) {
    // Limpiar es accesorio: si falla, la sincronización sigue siendo válida.
    console.error('[sync] no se pudieron limpiar los correos propios:', error)
  }
}

/** Alertas que se mandan a la IA a la vez. Más satura el límite por minuto gratuito. */
const EN_PARALELO = 3

/**
 * Tiempo a partir del cual no se empieza ninguna alerta nueva. Vercel corta la
 * función a los 300 s; lo que quede sin procesar entra en la siguiente
 * sincronización, porque solo se marcan como procesadas las que terminaron.
 */
const PRESUPUESTO_MS = 200_000

/** Tiempo máximo de cada llamada a la IA durante la sincronización. */
const TIEMPO_POR_ALERTA_MS = 60_000

export async function sincronizar(): Promise<ResultadoSync> {
  const inicio = Date.now()
  const consulta = opcional('GMAIL_QUERY') ?? CONSULTA_POR_DEFECTO
  const maximo = Number(opcional('SYNC_MAX_CORREOS') ?? MAXIMO_POR_DEFECTO)

  const ids = await listarMensajes(consulta, maximo)
  const yaProcesadas = await alertasYaProcesadas(ids)

  const ofertas: Oferta[] = []
  const actualizaciones = []
  const alertasPendientes: { mensaje: MensajeGmail; fuente: FuenteOferta }[] = []
  let omitidos = 0

  for (const id of ids) {
    // Alerta ya leída en otra sincronización: no se gasta otra llamada a la IA.
    if (yaProcesadas.has(id)) continue

    const mensaje = await obtenerMensaje(id)

    if (esCorreoPropio(mensaje)) {
      omitidos++
      continue
    }

    const { tipo, fuente } = clasificar(mensaje)

    if (tipo === 'alerta') {
      alertasPendientes.push({ mensaje, fuente })
    } else {
      const posicion = await posicionEnHilo(mensaje)

      // Última barrera: el hilo confirma que el mensaje lo mandaste tú aunque
      // las etiquetas del listado dijeran otra cosa.
      if (posicion.esPropio) {
        omitidos++
        continue
      }

      actualizaciones.push(construirActualizacion(mensaje, posicion))
    }
  }

  // Las alertas, que son las lentas (IA), se procesan de varias en varias.
  const procesadas: string[] = []
  let sinTiempo = 0
  const cola = [...alertasPendientes]
  const trabajador = async () => {
    for (let alerta = cola.shift(); alerta; alerta = cola.shift()) {
      if (Date.now() - inicio > PRESUPUESTO_MS) {
        sinTiempo++
        continue
      }
      try {
        ofertas.push(
          ...(await extraerOfertas(alerta.mensaje, alerta.fuente, {
            tiempoMaximoMs: TIEMPO_POR_ALERTA_MS,
          })),
        )
        procesadas.push(alerta.mensaje.id)
      } catch (error) {
        // Una alerta que la IA no supo parsear no tumba la sincronización: se
        // registra y se reintentará en la siguiente, porque no se marca.
        console.error(`[sync] no se pudo extraer ofertas del mensaje ${alerta.mensaje.id}:`, error)
      }
    }
  }
  await Promise.all(Array.from({ length: EN_PARALELO }, trabajador))
  await marcarAlertasProcesadas(procesadas)
  if (sinTiempo > 0) {
    console.log(`[sync] ${sinTiempo} alertas quedan para la próxima sincronización (sin tiempo)`)
  }

  if (omitidos > 0) {
    console.log(`[sync] ${omitidos} mensajes omitidos por ser enviados/borradores`)
  }

  await limpiarCorreosPropios()

  const resultado: ResultadoSync = {
    revisados: ids.length - omitidos,
    ofertasNuevas: await agregarOfertas(ofertas),
    actualizacionesNuevas: await agregarActualizaciones(actualizaciones),
    fecha: new Date().toISOString(),
  }

  await guardarUltimaSync(resultado)
  return resultado
}
