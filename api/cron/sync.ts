/**
 * Sincronización automática con Gmail, invocada por Vercel Cron.
 *
 * La frecuencia está en `vercel.json` → `crons`. Vercel llama a esta ruta con
 * `Authorization: Bearer <CRON_SECRET>`; sin esa cabecera no se ejecuta, para
 * que nadie pueda disparar sincronizaciones (y gastar saldo de OpenRouter)
 * llamando a la URL.
 */

import { createHash, timingSafeEqual } from 'node:crypto'
import { fail, ok } from '../../server/http.js'
import { sincronizar } from '../../server/sync.js'

const huella = (valor: string): Buffer => createHash('sha256').update(valor, 'utf8').digest()

export async function GET(req: Request): Promise<Response> {
  const secreto = process.env.CRON_SECRET?.trim()
  // Falla cerrado: sin CRON_SECRET configurado no se atiende nada.
  if (!secreto) return fail(500, 'Falta la variable CRON_SECRET')

  const recibida = req.headers.get('authorization') ?? ''
  if (!timingSafeEqual(huella(recibida), huella(`Bearer ${secreto}`))) {
    return fail(401, 'No autorizado')
  }

  try {
    const resultado = await sincronizar()
    console.log(
      `[cron] ${resultado.revisados} correos → ${resultado.ofertasNuevas} ofertas, ${resultado.actualizacionesNuevas} actualizaciones`,
    )
    return ok(resultado)
  } catch (error) {
    console.error('[cron] la sincronización falló:', error)
    return fail(500, error instanceof Error ? error.message : 'Error inesperado')
  }
}
