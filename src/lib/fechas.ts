/** Formateo de fechas para la interfaz, siempre en español de Perú. */

const RELATIVO = new Intl.RelativeTimeFormat('es-PE', { numeric: 'auto' })

const UNIDADES: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 60 * 60 * 1000],
  ['month', 30 * 24 * 60 * 60 * 1000],
  ['day', 24 * 60 * 60 * 1000],
  ['hour', 60 * 60 * 1000],
  ['minute', 60 * 1000],
]

/** «hace 5 minutos», «ayer», «hace 3 días». */
export function hace(iso: string): string {
  const diferencia = Date.now() - new Date(iso).getTime()
  if (!Number.isFinite(diferencia)) return ''
  if (diferencia < 60_000) return 'hace un momento'

  for (const [unidad, milisegundos] of UNIDADES) {
    if (diferencia >= milisegundos) {
      return RELATIVO.format(-Math.floor(diferencia / milisegundos), unidad)
    }
  }
  return 'hace un momento'
}

/** «12 ago», para listas donde el año sobra. */
export const diaMes = (iso: string): string =>
  new Date(iso).toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })

/** «12 ago, 15:04», para la cabecera de un correo concreto. */
export const fechaHora = (iso: string): string =>
  new Date(iso).toLocaleString('es-PE', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
