/**
 * Catálogo de los CVs guardados en el repositorio.
 *
 * Los archivos viven en `assets/cv/` — deliberadamente FUERA de `public/`,
 * para que no queden servidos como URL pública. Solo las funciones pueden
 * leerlos; `vercel.json` los mete en el bundle con `includeFiles`.
 */

import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import type { CVAlmacenado, PerfilCV, PerfilEnvio } from '../shared/types.js'

/** Carpeta de los CVs, relativa a la raíz del proyecto. */
const CARPETA_CV = 'assets/cv'

/** Extensiones aceptadas, en orden de preferencia. */
const EXTENSIONES = ['.pdf', '.docx', '.doc'] as const

const MIME_POR_EXTENSION: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.doc': 'application/msword',
}

interface DefinicionPerfil {
  perfil: PerfilCV
  /** Nombre base del archivo, sin extensión. */
  nombreBase: string
  descripcion: string
}

/**
 * Los dos perfiles soportados. Para añadir uno más, amplía esta lista.
 *
 * `nombreBase` es también el nombre con el que llega el adjunto al reclutador,
 * por eso lleva el nombre completo y no un `cv-tech` genérico. El sufijo
 * distingue el formato: `FH` = Harvard, `FN` = normal. Al cambiar de CV,
 * respeta el nombre EXACTO del archivo (mayúsculas y guiones incluidos): el
 * servidor de Vercel es Linux y ahí `CV-` y `cv-` no son lo mismo.
 */
export const PERFILES: readonly DefinicionPerfil[] = [
  {
    perfil: 'tech',
    nombreBase: 'CV-Anderson-Benites-Yupanqui-FH',
    descripcion: 'CV formato Harvard — empresas de tecnología',
  },
  {
    perfil: 'general',
    nombreBase: 'CV_Benites_Yupanqui_Anderson_Santiago-FN',
    descripcion: 'CV formato normal — empresas que piden otra documentación',
  },
]

/** Un CV leído de disco, listo para adjuntar a un correo. */
export interface ArchivoCV {
  /** Nombre del archivo con extensión, tal y como se ve en el adjunto. */
  nombre: string
  contenido: Buffer
  mimeType: string
}

export const esPerfilValido = (valor: unknown): valor is PerfilCV =>
  typeof valor === 'string' && PERFILES.some((p) => p.perfil === valor)

/** Como `esPerfilValido`, pero admite también el CV adaptado a la oferta. */
export const esPerfilEnvioValido = (valor: unknown): valor is PerfilEnvio =>
  valor === 'adaptado' || esPerfilValido(valor)

const carpetaAbsoluta = (): string => path.join(process.cwd(), CARPETA_CV)

/**
 * Busca el archivo de un perfil probando las extensiones aceptadas.
 * Devuelve `null` si el CV todavía no se ha subido.
 */
async function resolverRuta(nombreBase: string): Promise<string | null> {
  for (const extension of EXTENSIONES) {
    const ruta = path.join(carpetaAbsoluta(), `${nombreBase}${extension}`)
    try {
      const info = await stat(ruta)
      if (info.isFile()) return ruta
    } catch {
      // No existe con esta extensión: probamos la siguiente.
    }
  }
  return null
}

/**
 * Lee el CV de un perfil.
 *
 * @throws Error si el perfil no existe o si aún no se ha subido el archivo.
 */
export async function leerCV(perfil: PerfilCV): Promise<ArchivoCV> {
  const definicion = PERFILES.find((p) => p.perfil === perfil)
  if (!definicion) throw new Error(`Perfil de CV desconocido: ${perfil}`)

  const ruta = await resolverRuta(definicion.nombreBase)
  if (!ruta) {
    throw new Error(
      `Falta el CV del perfil "${perfil}": añade ${CARPETA_CV}/${definicion.nombreBase}.pdf`,
    )
  }

  const extension = path.extname(ruta).toLowerCase()
  return {
    nombre: path.basename(ruta),
    contenido: await readFile(ruta),
    mimeType: MIME_POR_EXTENSION[extension] ?? 'application/octet-stream',
  }
}

/** Indica, para cada perfil, si su archivo ya está subido y cuánto ocupa. */
export async function listarCVs(): Promise<CVAlmacenado[]> {
  return Promise.all(
    PERFILES.map(async ({ perfil, nombreBase, descripcion }) => {
      const ruta = await resolverRuta(nombreBase)
      if (!ruta) return { perfil, descripcion, archivo: null, bytes: null }

      const info = await stat(ruta)
      return { perfil, descripcion, archivo: path.basename(ruta), bytes: info.size }
    }),
  )
}
