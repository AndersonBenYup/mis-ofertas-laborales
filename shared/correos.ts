/**
 * Detección de correos de contacto en el texto de una oferta
 * («envía tu CV a rrhh@empresa.com»). Si la oferta deja uno, se puede postular
 * por correo en vez de por el portal.
 */

/** Dominios que nunca son el correo de la empresa que contrata. */
const NO_SON_DE_LA_EMPRESA =
  /(computrabajo|bumeran|linkedin|indeed|laborum|google|gmail\.com\.example|example|sentry|wixpress)\./i

/** Buzones automáticos a los que no tiene sentido escribir. */
const BUZON_AUTOMATICO = /^(no-?reply|noresponder|no-?responder|mailer-daemon|notificaciones?)@/i

export function correosEnTexto(texto: string): string[] {
  const encontrados = texto.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? []
  const unicos = new Set<string>()
  for (const correo of encontrados) {
    const limpio = correo.toLowerCase().replace(/\.+$/, '')
    const dominio = limpio.split('@')[1] ?? ''
    if (NO_SON_DE_LA_EMPRESA.test(`${dominio}.`) || BUZON_AUTOMATICO.test(limpio)) continue
    // Restos de imágenes o recursos que parecen correos («logo@2x.png»).
    if (/\.(png|jpe?g|gif|svg|webp)$/i.test(limpio)) continue
    unicos.add(limpio)
  }
  return [...unicos]
}
