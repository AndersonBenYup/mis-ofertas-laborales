import type { Oferta } from '@/types'

/** Dominio de cada portal, para buscar la oferta cuando no hay enlace directo. */
const SITIOS: Partial<Record<Oferta['fuente'], string>> = {
  Computrabajo: 'computrabajo.com',
  Bumeran: 'bumeran.com.pe',
  Indeed: 'indeed.com',
}

/**
 * Búsqueda de la oferta en su portal. LinkedIn tiene buscador propio con
 * parámetros estables; para el resto se busca en Google dentro del portal,
 * que encuentra el aviso aunque su URL interna sea imposible de adivinar.
 */
export function enlaceBusqueda(oferta: Oferta): string {
  const consulta = `${oferta.puesto} ${oferta.empresa}`
  if (oferta.fuente === 'LinkedIn') {
    return `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(consulta)}`
  }
  const sitio = SITIOS[oferta.fuente]
  const q = `"${oferta.puesto}" ${oferta.empresa}${sitio ? ` site:${sitio}` : ''}`
  return `https://www.google.com/search?q=${encodeURIComponent(q)}`
}

/**
 * El correo de alerta del que salió la oferta, abierto en Gmail.
 *
 * `u/0` es la primera cuenta con sesión iniciada en el navegador: si tu Gmail
 * de ofertas no es la primera, Gmail abrirá otra bandeja.
 */
export const enlaceCorreo = (oferta: Oferta): string =>
  `https://mail.google.com/mail/u/0/#all/${encodeURIComponent(oferta.mensajeId)}`
