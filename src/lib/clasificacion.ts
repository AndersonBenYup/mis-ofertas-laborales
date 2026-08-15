/**
 * Clasificación de los correos recibidos, en el navegador.
 *
 * Se hace aquí y no en el backend a propósito: así se aplica también a los
 * correos que ya estaban guardados antes de existir estas reglas, sin migrar
 * nada ni volver a sincronizar. El coste es recalcularlo en cada render, que
 * para unos cientos de registros es imperceptible.
 */

import type { Actualizacion } from '@/types'

/** Qué es, en el fondo, un correo de la bandeja. */
export type TipoActualizacion =
  /** Te citan o quieren agendar. Lo más urgente. */
  | 'entrevista'
  /** Te piden datos o te hacen preguntas: hay que contestar. */
  | 'pregunta'
  /** Te descartan. Sirve para cerrar la oferta, no para responder. */
  | 'rechazo'
  /** Aviso automático del portal. No se puede responder a un `no-reply`. */
  | 'portal'
  /** Cualquier otra cosa: acuses de recibo, confirmaciones. */
  | 'aviso'

interface Rasgos {
  etiqueta: string
  /** Clases de Tailwind para la píldora de color. */
  clase: string
  /** Menor es más urgente. Ordena la bandeja y el resumen. */
  prioridad: number
  /** `false` cuando responder no tiene sentido (remitentes `no-reply`). */
  respondible: boolean
}

export const RASGOS: Record<TipoActualizacion, Rasgos> = {
  entrevista: {
    etiqueta: 'Entrevista',
    clase: 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/25',
    prioridad: 0,
    respondible: true,
  },
  pregunta: {
    etiqueta: 'Te preguntan',
    clase: 'bg-amber-400/10 text-amber-300 ring-amber-400/25',
    prioridad: 1,
    respondible: true,
  },
  aviso: {
    etiqueta: 'Aviso',
    clase: 'bg-sky-400/10 text-sky-300 ring-sky-400/25',
    prioridad: 2,
    respondible: true,
  },
  rechazo: {
    etiqueta: 'Descartado',
    clase: 'bg-rose-400/10 text-rose-300 ring-rose-400/25',
    prioridad: 3,
    respondible: true,
  },
  portal: {
    etiqueta: 'Del portal',
    clase: 'bg-white/5 text-noche-300 ring-white/10',
    prioridad: 4,
    respondible: false,
  },
}

/** Dominios de los portales: sus correos son automáticos, no de una persona. */
const DOMINIOS_PORTAL =
  /(linkedin|computrabajo|bumeran|indeed|glassdoor|laborum|jobs?\.|talent)\./i

/** Direcciones a las que no llega nadie aunque respondas. */
const BUZON_SIN_RESPUESTA = /(no-?reply|noreply|notificacion|no-?responder|donotreply)/i

const RECHAZO =
  /(no\s+(ha\s+sido|fuiste|has\s+sido|resultaste)\s+selecc)|(no\s+continuar[aá]s?)|(no\s+avanzar[aá]s?)|(otro\s+candidat)|(perfil\s+no\s+se\s+ajusta)|(no\s+se\s+ajusta\s+a\s+(lo\s+que|los\s+requisitos))|(lamentamos\s+(informar|comunicar))|(proceso\s+(ha\s+)?(finalizado|concluido|cerrado))|(en\s+esta\s+ocasi[oó]n\s+no)|(hemos\s+decidido\s+continuar\s+con)/i

const ENTREVISTA =
  /(entrevista)|(videollamada)|(video\s?llamada)|(agendar)|(agendemos)|(coordinar\s+(una\s+)?(reuni[oó]n|horario|llamada))|(disponibilidad\s+para\s+(una\s+)?(reuni[oó]n|entrevista|llamada))|(google\s+meet)|(\bzoom\b)|(microsoft\s+teams)|(nos\s+gustar[ií]a\s+conversar)|(programar\s+una\s+)/i

/**
 * Deduce de qué va un correo.
 *
 * El orden importa: un rechazo puede contener la palabra «entrevista» («tras la
 * entrevista hemos decidido…»), así que se descarta primero.
 */
export function tipoDe(actualizacion: Actualizacion): TipoActualizacion {
  const texto = `${actualizacion.asunto}\n${actualizacion.extracto}`

  if (
    DOMINIOS_PORTAL.test(actualizacion.correoRemitente) ||
    BUZON_SIN_RESPUESTA.test(actualizacion.correoRemitente)
  ) {
    return 'portal'
  }

  if (RECHAZO.test(texto)) return 'rechazo'
  if (ENTREVISTA.test(texto)) return 'entrevista'
  if (actualizacion.tienePreguntas) return 'pregunta'
  return 'aviso'
}

/** Actualización con su tipo ya calculado, para no recalcularlo en cada uso. */
export interface ActualizacionClasificada extends Actualizacion {
  tipo: TipoActualizacion
}

export const clasificarTodas = (
  actualizaciones: Actualizacion[],
): ActualizacionClasificada[] =>
  actualizaciones.map((actualizacion) => ({
    ...actualizacion,
    tipo: tipoDe(actualizacion),
  }))

/**
 * ¿Espera algo de ti?
 *
 * Es la pregunta que gobierna toda la pantalla de inicio: si es `true`, el
 * correo aparece en «Por hacer»; si no, es historial.
 */
export const esperaRespuesta = (a: ActualizacionClasificada): boolean =>
  !a.respondida &&
  !a.archivada &&
  RASGOS[a.tipo].respondible &&
  (a.tipo === 'entrevista' || a.tipo === 'pregunta')

/** Ordena por urgencia y, dentro de la misma urgencia, por fecha descendente. */
export const porUrgencia = (
  a: ActualizacionClasificada,
  b: ActualizacionClasificada,
): number =>
  RASGOS[a.tipo].prioridad - RASGOS[b.tipo].prioridad || b.fecha.localeCompare(a.fecha)
