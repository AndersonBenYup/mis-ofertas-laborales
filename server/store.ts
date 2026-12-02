/**
 * Persistencia sobre Redis (Upstash, desde el Marketplace de Vercel).
 *
 * Guardamos cada colección como un único valor JSON en vez de una clave por
 * registro: a esta escala (cientos de ofertas de una sola persona) evita el
 * problema N+1 al listar y es mucho más rápido.
 *
 * Contrapartida asumida: dos escrituras simultáneas —por ejemplo el cron de
 * sincronización justo mientras cambias un estado desde la web— podrían pisarse.
 * Con un solo usuario la probabilidad es despreciable.
 */

import { Redis } from '@upstash/redis'
import type { Actualizacion, Oferta, Preparacion, ResultadoSync } from '../shared/types.js'

/** Prefijo de todas las claves, por si la base de datos se comparte. */
const PREFIJO = 'ofertas-laborales:'

const CLAVE_OFERTAS = `${PREFIJO}ofertas`
const CLAVE_ACTUALIZACIONES = `${PREFIJO}actualizaciones`
const CLAVE_SYNC = `${PREFIJO}ultima-sync`
const clavePreparacion = (ofertaId: string) => `${PREFIJO}preparacion:${ofertaId}`

let cliente: Redis | null = null

/**
 * La integración de Upstash en Vercel crea `KV_REST_API_URL` y
 * `KV_REST_API_TOKEN`; si creaste la base de datos en upstash.com a mano, se
 * llaman `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN`. Valen ambas.
 */
function store(): Redis {
  if (cliente) return cliente

  const url = (process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL)?.trim()
  const token = (process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN)?.trim()
  if (!url || !token) {
    throw new Error(
      'Falta la base de datos: conecta Upstash Redis en Vercel → Storage (crea KV_REST_API_URL y KV_REST_API_TOKEN) y vuelve a desplegar.',
    )
  }

  cliente = new Redis({ url, token })
  return cliente
}

async function leerColeccion<T>(clave: string): Promise<T[]> {
  // El cliente de Upstash serializa y parsea el JSON solo.
  const datos = await store().get<T[]>(clave)
  return Array.isArray(datos) ? datos : []
}

async function escribirColeccion<T>(clave: string, valores: T[]): Promise<void> {
  await store().set(clave, valores)
}

/* -------------------------------------------------------------------------- */
/*                                   Ofertas                                  */
/* -------------------------------------------------------------------------- */

/** Todas las ofertas, de la más reciente a la más antigua. */
export async function listarOfertas(): Promise<Oferta[]> {
  const ofertas = await leerColeccion<Oferta>(CLAVE_OFERTAS)
  return ofertas.sort((a, b) => b.fechaDeteccion.localeCompare(a.fechaDeteccion))
}

/**
 * Añade las ofertas que aún no existan (deduplicando por `id`).
 * @returns cuántas se guardaron realmente.
 */
export async function agregarOfertas(nuevas: Oferta[]): Promise<number> {
  if (nuevas.length === 0) return 0

  const existentes = await leerColeccion<Oferta>(CLAVE_OFERTAS)
  const conocidos = new Set(existentes.map((o) => o.id))

  const aInsertar = nuevas.filter((oferta) => {
    if (conocidos.has(oferta.id)) return false
    conocidos.add(oferta.id) // evita duplicados dentro del propio lote
    return true
  })

  if (aInsertar.length > 0) {
    await escribirColeccion(CLAVE_OFERTAS, [...existentes, ...aInsertar])
  }
  return aInsertar.length
}

/** Aplica cambios parciales a una oferta. Devuelve `null` si no existe. */
export async function actualizarOferta(
  id: string,
  cambios: Partial<Oferta>,
): Promise<Oferta | null> {
  const ofertas = await leerColeccion<Oferta>(CLAVE_OFERTAS)
  const indice = ofertas.findIndex((o) => o.id === id)
  if (indice === -1) return null

  // `id` nunca se sobrescribe: es la clave de deduplicación.
  const actualizada: Oferta = { ...ofertas[indice], ...cambios, id }
  ofertas[indice] = actualizada
  await escribirColeccion(CLAVE_OFERTAS, ofertas)
  return actualizada
}

export async function obtenerOferta(id: string): Promise<Oferta | null> {
  const ofertas = await leerColeccion<Oferta>(CLAVE_OFERTAS)
  return ofertas.find((o) => o.id === id) ?? null
}

/* -------------------------------------------------------------------------- */
/*                              Actualizaciones                               */
/* -------------------------------------------------------------------------- */

/** Actualizaciones de postulación, de la más reciente a la más antigua. */
export async function listarActualizaciones(): Promise<Actualizacion[]> {
  const items = await leerColeccion<Actualizacion>(CLAVE_ACTUALIZACIONES)
  return items.sort((a, b) => b.fecha.localeCompare(a.fecha))
}

/** Añade las actualizaciones que aún no existan. Devuelve cuántas se guardaron. */
export async function agregarActualizaciones(nuevas: Actualizacion[]): Promise<number> {
  if (nuevas.length === 0) return 0

  const existentes = await leerColeccion<Actualizacion>(CLAVE_ACTUALIZACIONES)
  const conocidos = new Set(existentes.map((a) => a.id))

  const aInsertar = nuevas.filter((item) => {
    if (conocidos.has(item.id)) return false
    conocidos.add(item.id)
    return true
  })

  if (aInsertar.length > 0) {
    await escribirColeccion(CLAVE_ACTUALIZACIONES, [...existentes, ...aInsertar])
  }
  return aInsertar.length
}

export async function obtenerActualizacion(id: string): Promise<Actualizacion | null> {
  const items = await leerColeccion<Actualizacion>(CLAVE_ACTUALIZACIONES)
  return items.find((a) => a.id === id) ?? null
}

/** Aplica cambios parciales a una actualización. Devuelve `null` si no existe. */
export async function actualizarActualizacion(
  id: string,
  cambios: Partial<Actualizacion>,
): Promise<Actualizacion | null> {
  const items = await leerColeccion<Actualizacion>(CLAVE_ACTUALIZACIONES)
  const indice = items.findIndex((a) => a.id === id)
  if (indice === -1) return null

  // `id` nunca se sobrescribe: es la clave de deduplicación.
  const actualizada: Actualizacion = { ...items[indice], ...cambios, id }
  items[indice] = actualizada
  await escribirColeccion(CLAVE_ACTUALIZACIONES, items)
  return actualizada
}

/** Marca una actualización como ya respondida desde la app. */
export async function marcarRespondida(id: string): Promise<void> {
  await actualizarActualizacion(id, { respondida: true })
}

/**
 * Borra las actualizaciones que cumplan una condición. Devuelve cuántas cayeron.
 *
 * Existe para limpiar lo que se guardó por error —correos tuyos que entraron
 * como si fueran de RRHH—, porque `tienePreguntas` se calcula al sincronizar y
 * queda congelado en la base de datos: arreglar la clasificación no reordena lo viejo.
 */
export async function eliminarActualizaciones(
  condicion: (a: Actualizacion) => boolean,
): Promise<number> {
  const items = await leerColeccion<Actualizacion>(CLAVE_ACTUALIZACIONES)
  const conservadas = items.filter((a) => !condicion(a))

  const eliminadas = items.length - conservadas.length
  if (eliminadas > 0) await escribirColeccion(CLAVE_ACTUALIZACIONES, conservadas)
  return eliminadas
}

/* -------------------------------------------------------------------------- */
/*                              Última sincronización                         */
/* -------------------------------------------------------------------------- */

export async function guardarUltimaSync(resultado: ResultadoSync): Promise<void> {
  await store().set(CLAVE_SYNC, resultado)
}

export async function leerUltimaSync(): Promise<ResultadoSync | null> {
  return (await store().get<ResultadoSync>(CLAVE_SYNC)) ?? null
}

/* -------------------------------------------------------------------------- */
/*                         Preparación de postulaciones                       */
/* -------------------------------------------------------------------------- */

/*
 * Cada oferta guarda su preparación (descripción, CV adaptado, preguntas) en
 * una clave propia. Un CV pesa varios KB: meterlo en la colección de ofertas
 * haría que cada listado descargara todos los CVs adaptados.
 */

export const preparacionVacia = (ofertaId: string): Preparacion => ({
  ofertaId,
  descripcion: '',
  cv: null,
  preguntas: [],
  actualizada: null,
})

export async function obtenerPreparacion(ofertaId: string): Promise<Preparacion> {
  const guardada = await store().get<Preparacion>(clavePreparacion(ofertaId))
  return guardada ? { ...preparacionVacia(ofertaId), ...guardada, ofertaId } : preparacionVacia(ofertaId)
}

export async function guardarPreparacion(preparacion: Preparacion): Promise<Preparacion> {
  const guardada: Preparacion = { ...preparacion, actualizada: new Date().toISOString() }
  await store().set(clavePreparacion(preparacion.ofertaId), guardada)
  return guardada
}


/* -------------------------------------------------------------------------- */
/*                     Correos de alerta ya procesados                        */
/* -------------------------------------------------------------------------- */

/*
 * Sin esta lista, cada sincronización volvía a mandar a la IA los mismos
 * correos de alerta: con los modelos gratuitos (unas 50 peticiones al día)
 * eso agotaba la cuota en tres o cuatro sincronizaciones.
 */
const CLAVE_PROCESADOS = `${PREFIJO}alertas-procesadas`

/** Devuelve cuáles de estos IDs de mensaje ya se procesaron. */
export async function alertasYaProcesadas(ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set()
  const marcas = await store().smismember(CLAVE_PROCESADOS, ids)
  return new Set(ids.filter((_, i) => marcas[i] === 1))
}

export async function marcarAlertasProcesadas(ids: string[]): Promise<void> {
  if (ids.length === 0) return
  const [primero, ...resto] = ids
  await store().sadd(CLAVE_PROCESADOS, primero, ...resto)
}
