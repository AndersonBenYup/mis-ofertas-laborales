import type { Config } from '@netlify/functions'
import { sincronizar } from '../lib/sync'

/**
 * Sincronización automática con Gmail.
 *
 * Netlify invoca esta función según `schedule`; no es accesible por HTTP. Para
 * cambiar la frecuencia, edita el cron de abajo (sintaxis cron estándar, UTC).
 */
export default async () => {
  const resultado = await sincronizar()
  console.log(
    `[sync-programado] ${resultado.revisados} correos → ${resultado.ofertasNuevas} ofertas, ${resultado.actualizacionesNuevas} actualizaciones`,
  )
}

/** Cada 3 horas. Ajusta a tu gusto: '0 * * * *' sería cada hora. */
export const config: Config = { schedule: '0 */3 * * *' }
