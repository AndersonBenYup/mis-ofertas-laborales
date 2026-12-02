/** Cliente tipado de las funciones de Vercel (`/api/*`). */

import type {
  Actualizacion,
  ApiResponse,
  BorradorRespuesta,
  CVAlmacenado,
  CVEstructurado,
  EstadoPostulacion,
  Oferta,
  PerfilCV,
  PerfilEnvio,
  Pregunta,
  Preparacion,
  ResultadoSync,
} from '@shared/types'

/* ----------------------------- Clave de acceso ---------------------------- */

const CABECERA_CLAVE = 'x-clave-acceso'
const ALMACEN_CLAVE = 'mis-ofertas:clave'

/** Se lanza cuando el backend responde 401: la interfaz vuelve a pedir la clave. */
export class ErrorNoAutorizado extends Error {
  constructor(mensaje = 'Clave de acceso incorrecta') {
    super(mensaje)
    this.name = 'ErrorNoAutorizado'
  }
}

export const leerClave = (): string | null => localStorage.getItem(ALMACEN_CLAVE)
export const guardarClave = (clave: string): void => localStorage.setItem(ALMACEN_CLAVE, clave)
export const olvidarClave = (): void => localStorage.removeItem(ALMACEN_CLAVE)

/**
 * Desenvuelve `{ ok, data }` y convierte cualquier fallo en una excepción con
 * el mensaje real del backend, para poder mostrarlo en la interfaz.
 */
async function pedir<T>(ruta: string, init?: RequestInit): Promise<T> {
  const cabeceras: Record<string, string> = {}
  if (init?.body !== undefined) cabeceras['content-type'] = 'application/json'

  const clave = leerClave()
  if (clave) cabeceras[CABECERA_CLAVE] = clave

  const respuesta = await fetch(ruta, {
    ...init,
    headers: { ...cabeceras, ...(init?.headers as Record<string, string> | undefined) },
  })

  // Si las funciones no están corriendo, el fallback del SPA devuelve el
  // index.html con un 200 y el JSON.parse falla con un mensaje incomprensible.
  // Detectarlo aquí ahorra un buen rato de depuración.
  const tipo = respuesta.headers.get('content-type') ?? ''
  if (!tipo.includes('application/json')) {
    throw new Error(
      `${ruta} no devolvió JSON. Las funciones no están activas: arranca el proyecto con "vercel dev" (puerto 3000) en vez de "npm run dev".`,
    )
  }

  let datos: ApiResponse<T>
  try {
    datos = (await respuesta.json()) as ApiResponse<T>
  } catch {
    throw new Error(`El servidor devolvió una respuesta no válida (HTTP ${respuesta.status})`)
  }

  // La clave guardada ya no sirve (cambió, o nunca fue válida): se descarta para
  // que la próxima carga muestre la pantalla de acceso en vez de reintentar.
  if (respuesta.status === 401) {
    olvidarClave()
    throw new ErrorNoAutorizado(datos.ok ? undefined : datos.error)
  }

  if (!datos.ok) throw new Error(datos.error)
  if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`)
  return datos.data
}

/* -------------------------------- Estado -------------------------------- */

export interface Salud {
  status: string
  timestamp: string
  variables: Record<string, boolean>
  ultimaSync: ResultadoSync | null
}

export const getSalud = (): Promise<Salud> => pedir<Salud>('/api/health')

/* -------------------------------- Ofertas ------------------------------- */

export const getOfertas = (): Promise<Oferta[]> => pedir<Oferta[]>('/api/ofertas')

export const patchOferta = (
  id: string,
  cambios: { estado?: EstadoPostulacion; perfilEnviado?: PerfilEnvio; correoContacto?: string },
): Promise<Oferta> =>
  pedir<Oferta>(`/api/ofertas/${id}`, { method: 'PATCH', body: JSON.stringify(cambios) })

/* ---------------------------- Actualizaciones --------------------------- */

export const getActualizaciones = (): Promise<Actualizacion[]> =>
  pedir<Actualizacion[]>('/api/actualizaciones')

export const patchActualizacion = (
  id: string,
  cambios: { archivada?: boolean; respondida?: boolean },
): Promise<Actualizacion> =>
  pedir<Actualizacion>(`/api/actualizaciones/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(cambios),
  })

/* ---------------------------------- CVs --------------------------------- */

export const getCVs = (): Promise<CVAlmacenado[]> => pedir<CVAlmacenado[]>('/api/cv')

/* --------------------------------- Sync --------------------------------- */

export const sincronizar = (): Promise<ResultadoSync> =>
  pedir<ResultadoSync>('/api/sync', { method: 'POST' })

/* ------------------------------- Borradores ----------------------------- */

export const generarBorradorPostulacion = (
  ofertaId: string,
  instrucciones?: string,
): Promise<BorradorRespuesta> =>
  pedir<BorradorRespuesta>('/api/borrador', {
    method: 'POST',
    body: JSON.stringify({ tipo: 'postulacion', ofertaId, instrucciones }),
  })

export const generarBorradorRespuesta = (
  actualizacionId: string,
  instrucciones?: string,
): Promise<BorradorRespuesta> =>
  pedir<BorradorRespuesta>('/api/borrador', {
    method: 'POST',
    body: JSON.stringify({ tipo: 'respuesta', actualizacionId, instrucciones }),
  })

/* ------------------------------ Preparación ----------------------------- */

const rutaPreparacion = (ofertaId: string) => `/api/preparacion/${encodeURIComponent(ofertaId)}`

export const getPreparacion = (ofertaId: string): Promise<Preparacion> =>
  pedir<Preparacion>(rutaPreparacion(ofertaId))

export const getCVBase = (ofertaId: string): Promise<CVEstructurado> =>
  pedir<CVEstructurado>(`${rutaPreparacion(ofertaId)}?formato=base`)

export const guardarPreparacion = (
  ofertaId: string,
  cambios: { descripcion?: string; cv?: CVEstructurado | null; preguntas?: Pregunta[] },
): Promise<Preparacion> =>
  pedir<Preparacion>(rutaPreparacion(ofertaId), { method: 'PUT', body: JSON.stringify(cambios) })

/** Intenta leer la descripción desde el enlace de la oferta (falla con LinkedIn). */
export const leerDescripcionOferta = (ofertaId: string): Promise<Preparacion> =>
  pedir<Preparacion>(rutaPreparacion(ofertaId), {
    method: 'POST',
    body: JSON.stringify({ accion: 'descripcion' }),
  })

export const adaptarCV = (ofertaId: string, instrucciones?: string): Promise<Preparacion> =>
  pedir<Preparacion>(rutaPreparacion(ofertaId), {
    method: 'POST',
    body: JSON.stringify({ accion: 'cv', instrucciones }),
  })

export const responderPreguntas = (
  ofertaId: string,
  preguntas: string[],
  instrucciones?: string,
): Promise<Preparacion> =>
  pedir<Preparacion>(rutaPreparacion(ofertaId), {
    method: 'POST',
    body: JSON.stringify({ accion: 'respuestas', preguntas, instrucciones }),
  })

/**
 * Descarga el PDF del CV adaptado. No sirve un enlace normal: la petición
 * necesita la cabecera con la clave de acceso.
 */
export async function descargarCVAdaptado(ofertaId: string): Promise<void> {
  const clave = leerClave()
  const respuesta = await fetch(`${rutaPreparacion(ofertaId)}?formato=pdf`, {
    headers: clave ? { [CABECERA_CLAVE]: clave } : {},
  })
  if (!respuesta.ok) {
    const datos = (await respuesta.json().catch(() => null)) as ApiResponse<unknown> | null
    throw new Error(datos && !datos.ok ? datos.error : `HTTP ${respuesta.status}`)
  }
  const nombre =
    /filename="([^"]+)"/.exec(respuesta.headers.get('content-disposition') ?? '')?.[1] ??
    'CV-adaptado.pdf'
  const url = URL.createObjectURL(await respuesta.blob())
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = nombre
  enlace.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/* --------------------------------- Envío -------------------------------- */

export interface ResultadoPostulacion {
  mensajeId: string
  adjunto: string
  oferta: Oferta | null
}

export const postular = (envio: {
  ofertaId: string
  perfil: PerfilEnvio
  correoDestino: string
  asunto: string
  cuerpo: string
}): Promise<ResultadoPostulacion> =>
  pedir<ResultadoPostulacion>('/api/postular', {
    method: 'POST',
    body: JSON.stringify(envio),
  })

export const responder = (respuesta: {
  actualizacionId: string
  asunto: string
  cuerpo: string
  perfil?: PerfilCV
}): Promise<{ mensajeId: string; para: string }> =>
  pedir('/api/responder', { method: 'POST', body: JSON.stringify(respuesta) })
