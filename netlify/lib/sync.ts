/**
 * Sincronización con Gmail: lee los correos recientes, separa alertas de
 * ofertas de las actualizaciones de postulación, y guarda lo nuevo.
 *
 * Es idempotente: se puede ejecutar tantas veces como haga falta, porque la
 * deduplicación ocurre en `store.ts` por el `id` de cada registro.
 */

import type { Oferta, ResultadoSync } from '../../shared/types'
import { opcional } from './env'
import { listarMensajes, obtenerMensaje } from './gmail'
import { clasificar, construirActualizacion, extraerOfertas } from './parsers'
import { agregarActualizaciones, agregarOfertas, guardarUltimaSync } from './store'

/** Búsqueda por defecto: portales de empleo + asuntos típicos de RRHH. */
const CONSULTA_POR_DEFECTO = [
  '(from:linkedin.com OR from:computrabajo.com OR from:bumeran.com OR from:indeed.com',
  'OR subject:(postulación OR postulacion OR candidatura OR entrevista OR vacante OR "proceso de selección"))',
  'newer_than:14d',
].join(' ')

/** Tope de correos por sincronización: cada alerta cuesta una llamada a Gemini. */
const MAXIMO_POR_DEFECTO = 25

export async function sincronizar(): Promise<ResultadoSync> {
  const consulta = opcional('GMAIL_QUERY') ?? CONSULTA_POR_DEFECTO
  const maximo = Number(opcional('SYNC_MAX_CORREOS') ?? MAXIMO_POR_DEFECTO)

  const ids = await listarMensajes(consulta, maximo)

  const ofertas: Oferta[] = []
  const actualizaciones = []

  for (const id of ids) {
    const mensaje = await obtenerMensaje(id)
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
      actualizaciones.push(construirActualizacion(mensaje))
    }
  }

  const resultado: ResultadoSync = {
    revisados: ids.length,
    ofertasNuevas: await agregarOfertas(ofertas),
    actualizacionesNuevas: await agregarActualizaciones(actualizaciones),
    fecha: new Date().toISOString(),
  }

  await guardarUltimaSync(resultado)
  return resultado
}
