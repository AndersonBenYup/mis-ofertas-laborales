import { useState } from 'react'
import { CompositorCorreo, type DatosEnvio } from '@/components/CompositorCorreo'
import * as api from '@/lib/api'
import type { Actualizacion, CVAlmacenado } from '@/types'

const formatearFecha = (iso: string): string =>
  new Date(iso).toLocaleString('es-PE', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })

interface Props {
  actualizaciones: Actualizacion[]
  cvs: CVAlmacenado[]
  onCambio: () => void
}

export function Actualizaciones({ actualizaciones, cvs, onCambio }: Props) {
  const [respondiendo, setRespondiendo] = useState<Actualizacion | null>(null)
  const [abierta, setAbierta] = useState<string | null>(null)

  const enviarRespuesta = async (actualizacion: Actualizacion, datos: DatosEnvio) => {
    await api.responder({
      actualizacionId: actualizacion.id,
      asunto: datos.asunto,
      cuerpo: datos.cuerpo,
      perfil: datos.perfil,
    })
    setRespondiendo(null)
    onCambio()
  }

  if (actualizaciones.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-gray-300 bg-white px-6 py-10 text-center text-sm text-gray-500">
        No hay correos sobre tus postulaciones. Pulsa «Sincronizar» para revisar Gmail.
      </p>
    )
  }

  return (
    <div className="space-y-2">
      <ul className="space-y-2">
        {actualizaciones.map((actualizacion) => {
          const desplegada = abierta === actualizacion.id
          return (
            <li
              key={actualizacion.id}
              className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-medium text-gray-900">{actualizacion.asunto}</h3>
                    {actualizacion.tienePreguntas && !actualizacion.respondida && (
                      <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
                        Te preguntan algo
                      </span>
                    )}
                    {actualizacion.respondida && (
                      <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800 ring-1 ring-inset ring-emerald-200">
                        Respondida
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-sm text-gray-700">{actualizacion.empresa}</p>
                  <p className="mt-1 text-xs text-gray-500">
                    {actualizacion.correoRemitente} · {formatearFecha(actualizacion.fecha)}
                  </p>

                  <p
                    className={`mt-2 whitespace-pre-line text-sm text-gray-600 ${
                      desplegada ? '' : 'line-clamp-2'
                    }`}
                  >
                    {actualizacion.extracto}
                  </p>
                  <button
                    onClick={() => setAbierta(desplegada ? null : actualizacion.id)}
                    className="mt-1 text-xs font-medium text-brand-600 hover:underline"
                  >
                    {desplegada ? 'Ver menos' : 'Ver correo completo'}
                  </button>
                </div>

                <button
                  onClick={() => setRespondiendo(actualizacion)}
                  className="rounded-md bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700"
                >
                  Responder
                </button>
              </div>
            </li>
          )
        })}
      </ul>

      {respondiendo && (
        <CompositorCorreo
          titulo="Responder al reclutador"
          subtitulo={`${respondiendo.empresa} — ${respondiendo.asunto}`}
          correoDestino={respondiendo.correoRemitente}
          correoEditable={false}
          cvs={cvs}
          cvObligatorio={false}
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
