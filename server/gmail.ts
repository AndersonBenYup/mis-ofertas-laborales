/**
 * Cliente mínimo de la Gmail API sobre `fetch` (sin googleapis, para mantener
 * ligero el bundle de las funciones).
 *
 * Autenticación: OAuth2 con refresh token de larga duración. Ver README para
 * cómo obtenerlo y qué scopes hacen falta.
 */

import { requerido } from './env.js'

const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token'
const GMAIL_API = 'https://gmail.googleapis.com/gmail/v1/users/me'

/* -------------------------------------------------------------------------- */
/*                                   Tipos                                    */
/* -------------------------------------------------------------------------- */

export interface CabeceraGmail {
  name: string
  value: string
}

interface ParteGmail {
  mimeType?: string
  filename?: string
  headers?: CabeceraGmail[]
  body?: { size?: number; data?: string; attachmentId?: string }
  parts?: ParteGmail[]
}

export interface MensajeGmail {
  id: string
  threadId: string
  labelIds?: string[]
  snippet?: string
  internalDate?: string
  payload?: ParteGmail
}

/* -------------------------------------------------------------------------- */
/*                              Access token                                  */
/* -------------------------------------------------------------------------- */

/**
 * Cache del access token en el ámbito del módulo: sobrevive entre invocaciones
 * "calientes" de la misma función y evita pedir un token nuevo cada vez.
 */
let tokenCache: { valor: string; expiraEn: number } | null = null

async function obtenerAccessToken(): Promise<string> {
  const ahora = Date.now()
  // 60 s de margen para no usar un token a punto de caducar.
  if (tokenCache && tokenCache.expiraEn - 60_000 > ahora) return tokenCache.valor

  const cuerpo = new URLSearchParams({
    client_id: requerido('GMAIL_CLIENT_ID'),
    client_secret: requerido('GMAIL_CLIENT_SECRET'),
    refresh_token: requerido('GMAIL_REFRESH_TOKEN'),
    grant_type: 'refresh_token',
  })

  const respuesta = await fetch(OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: cuerpo.toString(),
  })

  const datos = (await respuesta.json()) as {
    access_token?: string
    expires_in?: number
    error?: string
    error_description?: string
  }

  if (!respuesta.ok || !datos.access_token) {
    // Se muestran el código y la descripción: Google responde "Unauthorized"
    // tanto para `invalid_client` (secret incorrecto) como para
    // `unauthorized_client` (token emitido para otro Client ID).
    const detalle =
      [datos.error, datos.error_description].filter(Boolean).join(': ') ||
      `HTTP ${respuesta.status}`
    throw new Error(
      `No se pudo renovar el token de Gmail: ${detalle}. Si dice "invalid_grant", el refresh token caducó o fue revocado: vuelve a generarlo.`,
    )
  }

  tokenCache = {
    valor: datos.access_token,
    expiraEn: ahora + (datos.expires_in ?? 3600) * 1000,
  }
  return tokenCache.valor
}

async function llamarGmail<T>(ruta: string, init?: RequestInit): Promise<T> {
  const token = await obtenerAccessToken()
  const respuesta = await fetch(`${GMAIL_API}${ruta}`, {
    ...init,
    headers: {
      ...init?.headers,
      authorization: `Bearer ${token}`,
    },
  })

  if (!respuesta.ok) {
    const texto = await respuesta.text()
    throw new Error(`Gmail API ${respuesta.status} en ${ruta}: ${texto.slice(0, 300)}`)
  }

  return (await respuesta.json()) as T
}

/* -------------------------------------------------------------------------- */
/*                              Lectura de correo                             */
/* -------------------------------------------------------------------------- */

/**
 * Lista los IDs de mensajes que cumplen una búsqueda de Gmail.
 *
 * @param consulta Sintaxis de búsqueda de Gmail (ej. `from:x newer_than:7d`).
 * @param maximo   Tope de mensajes a devolver.
 */
export async function listarMensajes(consulta: string, maximo = 50): Promise<string[]> {
  const ids: string[] = []
  let pageToken: string | undefined

  while (ids.length < maximo) {
    const params = new URLSearchParams({
      q: consulta,
      maxResults: String(Math.min(100, maximo - ids.length)),
    })
    if (pageToken) params.set('pageToken', pageToken)

    const pagina = await llamarGmail<{
      messages?: { id: string }[]
      nextPageToken?: string
    }>(`/messages?${params.toString()}`)

    for (const mensaje of pagina.messages ?? []) ids.push(mensaje.id)

    if (!pagina.nextPageToken) break
    pageToken = pagina.nextPageToken
  }

  return ids
}

/** Descarga un mensaje completo (cabeceras + cuerpo). */
export function obtenerMensaje(id: string): Promise<MensajeGmail> {
  return llamarGmail<MensajeGmail>(`/messages/${id}?format=full`)
}

/** Cache de la dirección propia: no cambia nunca durante la vida del proceso. */
let direccionPropia: string | null = null

/**
 * Dirección de la cuenta autorizada, en minúsculas.
 *
 * Sirve para reconocer los correos que has escrito tú: si el remitente eres tú,
 * no es una actualización de RRHH por mucho que el asunto lo parezca.
 */
export async function obtenerDireccionPropia(): Promise<string> {
  if (direccionPropia) return direccionPropia

  const perfil = await llamarGmail<{ emailAddress?: string }>('/profile')
  direccionPropia = (perfil.emailAddress ?? '').toLowerCase()
  return direccionPropia
}

/** Un mensaje del hilo, reducido a lo justo para situarlo en la conversación. */
export interface MensajeDelHilo {
  id: string
  labelIds: string[]
  /** Milisegundos desde epoch. `0` si Gmail no lo devuelve. */
  fecha: number
}

/**
 * Descarga los mensajes de un hilo, solo con etiquetas y fecha.
 *
 * Se pide `format=metadata` a propósito: basta para saber quién escribió qué y
 * cuándo, y evita descargar los cuerpos —y los adjuntos— de toda la
 * conversación, que es lo caro.
 */
export async function obtenerHilo(hiloId: string): Promise<MensajeDelHilo[]> {
  const hilo = await llamarGmail<{ messages?: MensajeGmail[] }>(
    `/threads/${hiloId}?format=metadata&metadataHeaders=From`,
  )

  return (hilo.messages ?? []).map((mensaje) => ({
    id: mensaje.id,
    labelIds: mensaje.labelIds ?? [],
    fecha: Number(mensaje.internalDate ?? 0) || 0,
  }))
}

/* -------------------------------------------------------------------------- */
/*                          Utilidades sobre mensajes                         */
/* -------------------------------------------------------------------------- */

/** Decodifica el base64url que usa Gmail para los cuerpos. */
function decodificarBase64Url(datos: string): string {
  return Buffer.from(datos.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')
}

/** Devuelve el valor de una cabecera, sin distinguir mayúsculas. */
export function cabecera(mensaje: MensajeGmail, nombre: string): string {
  const encontrada = mensaje.payload?.headers?.find(
    (h) => h.name.toLowerCase() === nombre.toLowerCase(),
  )
  return encontrada?.value ?? ''
}

/** Convierte HTML a texto plano de forma aproximada pero suficiente. */
export function htmlATexto(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n\s*\n+/g, '\n\n')
    .trim()
}

/**
 * Extrae el cuerpo del mensaje como texto plano, recorriendo las partes MIME.
 * Prefiere `text/plain`; si solo hay HTML, lo convierte.
 */
export function cuerpoTexto(mensaje: MensajeGmail): string {
  const plano: string[] = []
  const html: string[] = []

  const recorrer = (parte?: ParteGmail): void => {
    if (!parte) return
    const datos = parte.body?.data
    if (datos && !parte.filename) {
      if (parte.mimeType === 'text/plain') plano.push(decodificarBase64Url(datos))
      else if (parte.mimeType === 'text/html') html.push(decodificarBase64Url(datos))
    }
    for (const hija of parte.parts ?? []) recorrer(hija)
  }

  recorrer(mensaje.payload)

  if (plano.length > 0) return plano.join('\n').trim()
  if (html.length > 0) return htmlATexto(html.join('\n'))
  return mensaje.snippet ?? ''
}

/** Un enlace del correo junto con el texto que se ve al pulsarlo. */
export interface EnlaceCorreo {
  url: string
  texto: string
}

/**
 * Enlaces del HTML del mensaje con su texto visible.
 *
 * El texto es lo que permite saber a qué oferta lleva cada enlace: en una
 * alerta de LinkedIn el enlace de cada empleo es el propio título del puesto.
 * Las URLs se devuelven con las entidades HTML ya decodificadas (`&amp;` → `&`):
 * sin eso, los parámetros de los enlaces de seguimiento llegan rotos.
 */
export function enlacesConTexto(mensaje: MensajeGmail): EnlaceCorreo[] {
  const encontrados: EnlaceCorreo[] = []

  const recorrer = (parte?: ParteGmail): void => {
    if (!parte) return
    if (parte.mimeType === 'text/html' && parte.body?.data) {
      const html = decodificarBase64Url(parte.body.data)
      for (const [, atributos, interior] of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
        const href = /href\s*=\s*["'](https?:\/\/[^"']+)["']/i.exec(atributos)?.[1]
        if (!href) continue
        const url = href
          .replace(/&amp;/gi, '&')
          .replace(/&#x3D;|&#61;/gi, '=')
          .trim()
        // Imagen sin texto: se usa su `alt`, que suele ser el logo de la empresa.
        const alt = /alt\s*=\s*["']([^"']*)["']/i.exec(interior)?.[1] ?? ''
        const texto = (htmlATexto(interior) || alt).replace(/\s+/g, ' ').trim()
        encontrados.push({ url, texto })
      }
    }
    for (const hija of parte.parts ?? []) recorrer(hija)
  }

  recorrer(mensaje.payload)
  return encontrados
}

/** Extrae `correo@dominio` de una cabecera tipo `Nombre <correo@dominio>`. */
export function extraerCorreo(cabeceraDe: string): string {
  const conAngulos = cabeceraDe.match(/<([^>]+)>/)
  if (conAngulos) return conAngulos[1].trim().toLowerCase()
  const suelto = cabeceraDe.match(/[^\s<>,;]+@[^\s<>,;]+/)
  return suelto ? suelto[0].trim().toLowerCase() : ''
}

/* -------------------------------------------------------------------------- */
/*                                   Envío                                    */
/* -------------------------------------------------------------------------- */

/** Un archivo adjunto para `enviarCorreo`. */
export interface Adjunto {
  nombre: string
  mimeType: string
  contenido: Buffer
}

export interface CorreoSaliente {
  para: string
  asunto: string
  cuerpo: string
  adjuntos?: Adjunto[]
  /** Hilo de Gmail al que responder, si aplica. */
  hiloId?: string
  /** `Message-ID` del correo original, para que el cliente lo enhebre bien. */
  enRespuestaA?: string
}

/** Codifica el asunto en RFC 2047 para permitir tildes y ñ. */
function codificarAsunto(asunto: string): string {
  // eslint-disable-next-line no-control-regex
  if (/^[\x00-\x7F]*$/.test(asunto)) return asunto
  return `=?UTF-8?B?${Buffer.from(asunto, 'utf8').toString('base64')}?=`
}

/** Parte el base64 en líneas de 76 caracteres, como exige MIME. */
const enBloques = (base64: string): string => base64.replace(/(.{76})/g, '$1\r\n')

/** Construye el mensaje MIME (RFC 2822) que espera la Gmail API. */
function construirMime(correo: CorreoSaliente): string {
  const limite = `limite_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`
  const adjuntos = correo.adjuntos ?? []

  const cabeceras = [
    `To: ${correo.para}`,
    `Subject: ${codificarAsunto(correo.asunto)}`,
    'MIME-Version: 1.0',
  ]
  if (correo.enRespuestaA) {
    cabeceras.push(`In-Reply-To: ${correo.enRespuestaA}`, `References: ${correo.enRespuestaA}`)
  }

  // El cuerpo va en base64 y no en 7bit: los correos llevan tildes y ñ, y
  // declarar 7bit con bytes UTF-8 hace que lleguen con caracteres rotos.
  const cuerpoBase64 = enBloques(Buffer.from(correo.cuerpo, 'utf8').toString('base64'))

  if (adjuntos.length === 0) {
    cabeceras.push(
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
    )
    return `${cabeceras.join('\r\n')}\r\n${cuerpoBase64}`
  }

  cabeceras.push(`Content-Type: multipart/mixed; boundary="${limite}"`, '')

  const partes = [
    `--${limite}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    cuerpoBase64,
  ]

  for (const adjunto of adjuntos) {
    partes.push(
      `--${limite}`,
      `Content-Type: ${adjunto.mimeType}; name="${adjunto.nombre}"`,
      `Content-Disposition: attachment; filename="${adjunto.nombre}"`,
      'Content-Transfer-Encoding: base64',
      '',
      enBloques(adjunto.contenido.toString('base64')),
    )
  }

  partes.push(`--${limite}--`, '')
  return `${cabeceras.join('\r\n')}\r\n${partes.join('\r\n')}`
}

/** Envía un correo desde la cuenta autorizada. Devuelve el ID del mensaje. */
export async function enviarCorreo(correo: CorreoSaliente): Promise<{ id: string }> {
  const raw = Buffer.from(construirMime(correo), 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

  return llamarGmail<{ id: string }>('/messages/send', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(correo.hiloId ? { raw, threadId: correo.hiloId } : { raw }),
  })
}
