/**
 * Persistencia sobre Netlify Blobs.
 *
 * Guardamos cada colección como un único blob JSON en vez de un blob por
 * registro: a esta escala (cientos de ofertas de una sola persona) evita el
 * problema N+1 al listar y es mucho más rápido.
 *
 * Contrapartida asumida: dos escrituras simultáneas —por ejemplo el cron de
 * sincronización justo mientras cambias un estado desde la web— podrían pisarse.
 * Con un solo usuario la probabilidad es despreciable.
 */

import { getStore } from '@netlify/blobs'
import type { Actualizacion, Oferta, ResultadoSync } from '../../shared/types'

const NOMBRE_STORE = 'ofertas-laborales'

const CLAVE_OFERTAS = 'ofertas.json'
const CLAVE_ACTUALIZACIONES = 'actualizaciones.json'
const CLAVE_SYNC = 'ultima-sync.json'

const store = () => getStore(NOMBRE_STORE)

async function leerColeccion<T>(clave: string): Promise<T[]> {
  const datos = await store().get(clave, { type: 'json' })
  return Array.isArray(datos) ? (datos as T[]) : []
}

async function escribirColeccion<T>(clave: string, valores: T[]): Promise<void> {
  await store().setJSON(clave, valores)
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

/* -------------------------------------------------------------------------- */
/*                              Última sincronización                         */
/* -------------------------------------------------------------------------- */

export async function guardarUltimaSync(resultado: ResultadoSync): Promise<void> {
  await store().setJSON(CLAVE_SYNC, resultado)
}

export async function leerUltimaSync(): Promise<ResultadoSync | null> {
  const datos = await store().get(CLAVE_SYNC, { type: 'json' })
  return (datos as ResultadoSync | null) ?? null
}
