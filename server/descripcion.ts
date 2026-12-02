/**
 * Lectura, en la medida de lo posible, de la descripción de una oferta desde
 * la página de su enlace.
 *
 * Es deliberadamente modesta: si la página no se puede leer, devuelve `null`
 * y la interfaz pide pegar el texto. LinkedIn ni se intenta: sin sesión
 * iniciada solo devuelve una pantalla de login.
 */

/** Dominios que solo sirven la oferta con sesión iniciada. */
const REQUIEREN_LOGIN = /(^|\.)linkedin\.com$/i

/** Indicios de que lo que llegó es una pantalla de acceso, no la oferta. */
const PANTALLA_DE_LOGIN = /(inicia sesi[oó]n|iniciar sesi[oó]n|sign in to|log in to|captcha|access denied)/i

const MAXIMO_CARACTERES = 12_000
const TIEMPO_MAXIMO_MS = 8_000

const esDominioPublico = (host: string): boolean =>
  host.includes('.') &&
  !host.startsWith('[') &&
  !/^\d{1,3}(\.\d{1,3}){3}$/.test(host) &&
  !/(^|\.)(localhost|local|internal|localdomain)$/i.test(host)

/** Convierte HTML en texto legible, conservando los saltos de los bloques. */
function htmlATexto(html: string): string {
  return html
    .replace(/<(script|style|noscript|svg|head|nav|footer|header)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, codigo: string) => String.fromCharCode(Number(codigo)))
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim()
}

/**
 * Muchos portales publican la oferta como datos estructurados de schema.org
 * (`JobPosting`). Cuando están, son mucho más limpios que el HTML de la página.
 */
function descripcionDeJsonLd(html: string): string | null {
  const bloques = html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )
  for (const [, contenido] of bloques) {
    try {
      const datos: unknown = JSON.parse(contenido.trim())
      const candidatos = Array.isArray(datos) ? datos : [datos]
      for (const candidato of candidatos) {
        const c = candidato as { '@type'?: string; title?: string; description?: string }
        if (c?.['@type'] === 'JobPosting' && typeof c.description === 'string') {
          const titulo = c.title ? `${c.title}\n\n` : ''
          return titulo + htmlATexto(c.description)
        }
      }
    } catch {
      // JSON-LD mal formado: se prueba con el siguiente bloque.
    }
  }
  return null
}

/**
 * Intenta leer la descripción de la oferta.
 *
 * @returns el texto, o `null` si la página no se puede leer sin intervención.
 */
export async function leerDescripcion(url: string): Promise<string | null> {
  let destino: URL
  try {
    destino = new URL(url)
  } catch {
    return null
  }
  if (!/^https?:$/.test(destino.protocol)) return null
  if (REQUIEREN_LOGIN.test(destino.hostname)) return null
  // La URL sale de un correo, que cualquiera puede mandarte: solo se siguen
  // nombres de dominio públicos, nunca IPs ni nombres internos.
  if (!esDominioPublico(destino.hostname)) return null

  let html: string
  try {
    const respuesta = await fetch(destino, {
      redirect: 'follow',
      signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS),
      headers: {
        // Identificación genérica de navegador: varios portales devuelven 403
        // a cualquier cliente que no la envíe.
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
        'accept-language': 'es-PE,es;q=0.9',
      },
    })
    if (!respuesta.ok) return null
    if (!(respuesta.headers.get('content-type') ?? '').includes('html')) return null
    // Tras las redirecciones también puede acabar en un dominio con login.
    if (REQUIEREN_LOGIN.test(new URL(respuesta.url).hostname)) return null
    html = await respuesta.text()
  } catch {
    return null
  }

  const texto = descripcionDeJsonLd(html) ?? htmlATexto(html)
  if (texto.length < 200) return null
  if (PANTALLA_DE_LOGIN.test(texto.slice(0, 1500)) && texto.length < 3000) return null

  return texto.slice(0, MAXIMO_CARACTERES)
}
