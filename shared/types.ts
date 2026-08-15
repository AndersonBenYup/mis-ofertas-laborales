/**
 * Tipos e interfaces compartidos entre el frontend (src/) y las funciones
 * de Netlify (netlify/functions/).
 *
 * En `netlify/` se importan con ruta relativa (`../../shared/types`); en `src/`
 * se puede usar el alias `@shared/types`.
 */

/* -------------------------------------------------------------------------- */
/*                                     CVs                                    */
/* -------------------------------------------------------------------------- */

/**
 * Perfil de CV a usar según el tipo de oferta.
 *
 * - `tech`: formato Harvard, para empresas de tecnología.
 * - `general`: CV acompañado de certificados (estudios, único laboral, etc.).
 */
export type PerfilCV = 'tech' | 'general'

/** Estado de un CV guardado en `assets/cv/`. */
export interface CVAlmacenado {
  perfil: PerfilCV
  /** Descripción legible del perfil. */
  descripcion: string
  /** Nombre del archivo encontrado, o `null` si todavía no se ha subido. */
  archivo: string | null
  /** Tamaño en bytes, o `null` si el archivo no existe. */
  bytes: number | null
}

/* -------------------------------------------------------------------------- */
/*                                   Ofertas                                  */
/* -------------------------------------------------------------------------- */

/** Portal del que proviene la oferta. */
export type FuenteOferta = 'LinkedIn' | 'Computrabajo' | 'Bumeran' | 'Indeed' | 'otro'

/** En qué punto del proceso está una oferta. */
export type EstadoPostulacion =
  | 'nueva'
  | 'postulada'
  | 'entrevista'
  | 'rechazada'
  | 'descartada'

/** Una oferta detectada en el correo. */
export interface Oferta {
  /** Identificador estable, derivado de la URL o del asunto (ver `claveOferta`). */
  id: string
  fuente: FuenteOferta
  puesto: string
  empresa: string
  ubicacion?: string
  url?: string
  /** Fecha del correo que la trajo, en ISO 8601. */
  fechaDeteccion: string
  estado: EstadoPostulacion
  /** Perfil de CV enviado, si ya se postuló. */
  perfilEnviado?: PerfilCV
  /** Fecha de envío de la postulación, en ISO 8601. */
  fechaPostulacion?: string
  /** ID del mensaje de Gmail del que se extrajo. */
  mensajeId: string
  /** Correo de contacto, si se pudo detectar. */
  correoContacto?: string
}

/* -------------------------------------------------------------------------- */
/*                        Actualizaciones de postulación                      */
/* -------------------------------------------------------------------------- */

/** Correo sobre el estado de una postulación (respuesta de RRHH, rechazo, etc.). */
export interface Actualizacion {
  id: string
  /** ID del mensaje de Gmail, necesario para responder en el mismo hilo. */
  mensajeId: string
  /** ID del hilo de Gmail. */
  hiloId: string
  empresa: string
  asunto: string
  /** Remitente en formato `Nombre <correo@dominio>`. */
  remitente: string
  /** Dirección de correo del remitente, ya extraída. */
  correoRemitente: string
  fecha: string
  /** Cuerpo del correo en texto plano, recortado. */
  extracto: string
  /** `true` si el correo parece contener preguntas para el candidato. */
  tienePreguntas: boolean
  /**
   * `true` si ya se respondió.
   *
   * Se marca solo cuando el hilo contiene un correo tuyo posterior a este, así
   * que también cuenta lo que respondas desde Gmail, no solo desde la app.
   */
  respondida: boolean
  /**
   * `true` si es una respuesta real dentro de una conversación tuya: el hilo
   * contiene un correo tuyo anterior a este.
   *
   * Es la diferencia entre «RRHH te contestó» y «llegó un aviso automático que
   * habla de entrevistas». Opcional porque los registros guardados antes de
   * existir este campo no lo traen.
   */
  esRespuesta?: boolean
  /**
   * `true` si el correo está en la bandeja de entrada (etiqueta `INBOX`).
   *
   * Lo que archivas en Gmail deja de reclamar tu atención aquí también.
   */
  enBandeja?: boolean
  /**
   * `true` si se archivó a mano desde la bandeja.
   *
   * Opcional porque los registros guardados antes de existir este campo no lo
   * traen; `undefined` se trata como «no archivada».
   */
  archivada?: boolean
}

/* -------------------------------------------------------------------------- */
/*                                  Respuestas                                */
/* -------------------------------------------------------------------------- */

/** Borrador de respuesta generado por Gemini. */
export interface BorradorRespuesta {
  asunto: string
  cuerpo: string
}

/** Datos del candidato que alimentan al LLM para redactar respuestas. */
export interface PerfilCandidato {
  nombre: string
  titular: string
  anosExperiencia: number
  tecnologias: string[]
  ubicacion: string
  disponibilidad: string
  pretensionSalarial?: string
  notasAdicionales?: string
}

/* -------------------------------------------------------------------------- */
/*                                   Sync                                     */
/* -------------------------------------------------------------------------- */

/** Resumen de una sincronización con Gmail. */
export interface ResultadoSync {
  /** Correos de Gmail revisados. */
  revisados: number
  /** Ofertas nuevas guardadas (sin contar duplicadas). */
  ofertasNuevas: number
  /** Actualizaciones de postulación nuevas. */
  actualizacionesNuevas: number
  /** Momento de la sincronización, en ISO 8601. */
  fecha: string
}

/* -------------------------------------------------------------------------- */
/*                                  Envío                                     */
/* -------------------------------------------------------------------------- */

/** Petición para postular a una oferta enviando un CV. */
export interface EnvioPostulacion {
  ofertaId: string
  perfil: PerfilCV
  correoDestino: string
  asunto: string
  cuerpo: string
}

/** Envoltorio de respuesta estándar de las funciones serverless. */
export type ApiResponse<T> = { ok: true; data: T } | { ok: false; error: string }
