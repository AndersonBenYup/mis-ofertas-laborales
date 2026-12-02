import { useMemo, useState } from 'react'
import { CompositorCorreo, type DatosEnvio } from '@/components/CompositorCorreo'
import { Filtros } from '@/components/Filtros'
import { TarjetaCorreo } from '@/components/TarjetaCorreo'
import * as api from '@/lib/api'
import {
  esperaRespuesta,
  porUrgencia,
  RASGOS,
  type ActualizacionClasificada,
} from '@/lib/clasificacion'
import type { CVAlmacenado } from '@/types'

type Filtro = 'pendientes' | 'entrevistas' | 'todos' | 'portal' | 'archivados'

const TEXTOS: { valor: Filtro; texto: string }[] = [
  { valor: 'pendientes', texto: 'Por responder' },
  { valor: 'entrevistas', texto: 'Entrevistas' },
  { valor: 'todos', texto: 'Todos' },
  { valor: 'portal', texto: 'Del portal' },
  { valor: 'archivados', texto: 'Archivados' },
]

/** Qué correos entran en cada pestaña de la bandeja. */
const CRITERIOS: Record<Filtro, (a: ActualizacionClasificada) => boolean> = {
  pendientes: esperaRespuesta,
  entrevistas: (a) => a.tipo === 'entrevista' && !a.archivada,
  // «Todos» significa todos los que siguen en la bandeja: el ruido automático
  // del portal tiene su propia pestaña para no enterrar los correos de personas.
  todos: (a) => !a.archivada && a.tipo !== 'portal',
  portal: (a) => a.tipo === 'portal' && !a.archivada,
  archivados: (a) => a.archivada === true,
}

const VACIO: Record<Filtro, string> = {
  pendientes:
    'Nada pendiente. Cuando una empresa te escriba con preguntas o te cite, aparecerá aquí.',
  entrevistas: 'Todavía no hay citaciones a entrevista.',
  todos: 'No hay correos de empresas. Pulsa «Sincronizar» para revisar Gmail.',
  portal: 'No hay avisos automáticos de los portales.',
  archivados: 'No has archivado ningún correo.',
}

interface Props {
  actualizaciones: ActualizacionClasificada[]
  cvs: CVAlmacenado[]
  onCambio: () => void
  /** Filtro con el que se entra desde el resumen. */
  filtroInicial?: Filtro
}

/**
 * Bandeja de correos de empresas.
 *
 * Ordenada por urgencia y no por fecha: un rechazo de hoy importa menos que una
 * citación a entrevista de anteayer que sigue sin contestar.
 */
export function Actualizaciones({
  actualizaciones,
  cvs,
  onCambio,
  filtroInicial = 'pendientes',
}: Props) {
  const [filtro, setFiltro] = useState<Filtro>(filtroInicial)
  const [respondiendo, setRespondiendo] = useState<ActualizacionClasificada | null>(null)

  const opciones = useMemo(
    () =>
      TEXTOS.map(({ valor, texto }) => ({
        valor,
        texto,
        contador: actualizaciones.filter(CRITERIOS[valor]).length,
      })),
    [actualizaciones],
  )

  const visibles = useMemo(
    () => actualizaciones.filter(CRITERIOS[filtro]).sort(porUrgencia),
    [actualizaciones, filtro],
  )

  const archivar = async (actualizacion: ActualizacionClasificada) => {
    await api.patchActualizacion(actualizacion.id, { archivada: !actualizacion.archivada })
    onCambio()
  }

  const enviarRespuesta = async (
    actualizacion: ActualizacionClasificada,
    datos: DatosEnvio,
  ) => {
    await api.responder({
      actualizacionId: actualizacion.id,
      asunto: datos.asunto,
      cuerpo: datos.cuerpo,
      perfil: datos.perfil === 'adaptado' ? undefined : datos.perfil,
    })
    setRespondiendo(null)
    onCambio()
  }

  return (
    <div className="space-y-5">
      <Filtros opciones={opciones} activo={filtro} onCambiar={setFiltro} />

      {visibles.length === 0 ? (
        <p className="cristal border-dashed px-6 py-12 text-center text-sm text-noche-400">
          {VACIO[filtro]}
        </p>
      ) : (
        <ul className="space-y-3">
          {visibles.map((actualizacion) => (
            <TarjetaCorreo
              key={actualizacion.id}
              actualizacion={actualizacion}
              destacada={esperaRespuesta(actualizacion)}
              onResponder={
                RASGOS[actualizacion.tipo].respondible
                  ? () => setRespondiendo(actualizacion)
                  : undefined
              }
              onArchivar={() => void archivar(actualizacion)}
            />
          ))}
        </ul>
      )}

      {respondiendo && (
        <CompositorCorreo
          titulo="Responder al reclutador"
          subtitulo={`${respondiendo.empresa} — ${respondiendo.asunto}`}
          correoDestino={respondiendo.correoRemitente}
          correoEditable={false}
          cvs={cvs}
          cvObligatorio={false}
          autoGenerar
          onGenerar={(instrucciones) =>
            api.generarBorradorRespuesta(respondiendo.id, instrucciones)
          }
          onEnviar={(datos) => enviarRespuesta(respondiendo, datos)}
          onCerrar={() => setRespondiendo(null)}
        />
      )}
    </div>
  )
}

export type { Filtro as FiltroBandeja }
