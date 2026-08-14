/**
 * Control de acceso a las funciones.
 *
 * El sitio se publica en internet y las funciones pueden leer tu correo, enviar
 * correo en tu nombre y descargar tus CVs. Sin esta comprobación, cualquiera que
 * llegue a la URL podría hacerlo: los subdominios `.netlify.app` con HTTPS son
 * públicos en los registros de Certificate Transparency, así que no basta con
 * que la dirección sea difícil de adivinar.
 *
 * Es una clave compartida, no un sistema de usuarios: la app es de una sola
 * persona. Si algún día la usan varias, esto hay que sustituirlo por login real.
 */

import { createHash, timingSafeEqual } from 'node:crypto'

/** Cabecera en la que viaja la clave. Nunca por query string: acaba en los logs. */
export const CABECERA_CLAVE = 'x-clave-acceso'

export type ResultadoAcceso = 'ok' | 'sin-configurar' | 'denegado'

const huella = (valor: string): Buffer => createHash('sha256').update(valor, 'utf8').digest()

/**
 * Comprueba la clave de la petición contra `APP_CLAVE`.
 *
 * Falla cerrado: si la variable no está definida, no se atiende nada. Es
 * preferible a arrancar sin protección sin que nadie se entere.
 */
export function comprobarAcceso(req: Request): ResultadoAcceso {
  const esperada = process.env.APP_CLAVE?.trim()
  if (!esperada) return 'sin-configurar'

  const recibida = req.headers.get(CABECERA_CLAVE)
  if (!recibida) return 'denegado'

  // Se comparan los hashes y no las claves: `timingSafeEqual` exige que ambos
  // buffers midan lo mismo, y el SHA-256 siempre da 32 bytes aunque las claves
  // tengan longitudes distintas. Además el tiempo de comparación no depende de
  // cuántos caracteres iniciales haya acertado quien lo intenta.
  return timingSafeEqual(huella(recibida), huella(esperada)) ? 'ok' : 'denegado'
}
