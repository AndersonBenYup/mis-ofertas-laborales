import { useMemo, useState } from 'react'
import { CompositorCorreo, type DatosEnvio } from '@/components/CompositorCorreo'
import { Embudo } from '@/components/Embudo'
import { Metrica } from '@/components/Metrica'
import { TarjetaCorreo } from '@/components/TarjetaCorreo'
import * as api from '@/lib/api'
import {
  esperaRespuesta,
  porUrgencia,
  type ActualizacionClasificada,
} from '@/lib/clasificacion'
import { hace } from '@/lib/fechas'
import type { CVAlmacenado, EstadoPostulacion, Oferta, ResultadoSync } from '@/types'

/** Cuántos correos pendientes se muestran aquí antes de mandarte a la bandeja. */
const MAXIMO_EN_PORTADA = 3

interface Props {
  ofertas: Oferta[]
  actualizaciones: ActualizacionClasificada[]
  cvs: CVAlmacenado[]
  ultimaSync: ResultadoSync | null
  onIrOfertas: (estado: EstadoPostulacion | 'todas') => void
  onIrRespuestas: () => void
  onCambio: () => void
}

/**
 * Pantalla de inicio: qué tienes que hacer hoy, y en qué punto está todo.
 *
 * El orden de la página es deliberado — primero lo que espera por ti, después
 * las cifras. Un panel que abre con estadísticas obliga a buscar el trabajo
 * pendiente; este te lo pone delante.
 */
export function Resumen({
  ofertas,
  actualizaciones,
  cvs,
  ultimaSync,
  onIrOfertas,
  onIrRespuestas,
  onCambio,
}: Props) {
  const [respondiendo, setRespondiendo] = useState<ActualizacionClasificada | null>(null)

  const pendientes = useMemo(
    () => actualizaciones.filter(esperaRespuesta).sort(porUrgencia),
    [actualizaciones],
  )

  const cuenta = (estado: EstadoPostulacion) =>
    ofertas.filter((oferta) => oferta.estado === estado).length

  const nuevas = cuenta('nueva')
  const entrevistas = cuenta('entrevista')
  const activas = cuenta('postulada') + entrevistas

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

  const todoAlDia = pendientes.length === 0 && nuevas === 0

  return (
    <div className="space-y-8">
      {/* ─────────────────────────────  Por hacer  ───────────────────────── */}
      <section className="animate-aparecer">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-xl font-semibold tracking-tight text-white">Por hacer</h2>
          {ultimaSync && (
            <span className="flex items-center gap-1.5 text-xs text-noche-500">
              <span className="animate-respirar h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Sincronizado {hace(ultimaSync.fecha)}
            </span>
          )}
        </div>

        {todoAlDia ? (
          <p className="cristal mt-4 border-dashed px-6 py-12 text-center text-sm text-noche-400">
            {ofertas.length === 0 && actualizaciones.length === 0
              ? 'Todavía no hay nada. Pulsa «Sincronizar» para traer tus correos de Gmail.'
              : 'Todo al día. No hay correos esperando respuesta ni ofertas sin revisar.'}
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {nuevas > 0 && (
              <button
                onClick={() => onIrOfertas('nueva')}
                className="group flex w-full items-center gap-4 rounded-2xl border border-brand-400/25 bg-gradient-to-r from-brand-500/15 via-fuchsia-500/10 to-transparent p-4 text-left transition hover:border-brand-400/50 hover:from-brand-500/25"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-fuchsia-600 text-base font-semibold tabular-nums text-white shadow-halo">
                  {nuevas}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-white">
                    {nuevas === 1 ? 'oferta nueva sin revisar' : 'ofertas nuevas sin revisar'}
                  </span>
                  <span className="block text-xs text-noche-400">
                    Postula con tu CV y una carta escrita con IA
                  </span>
                </span>
                <span className="ml-auto shrink-0 text-brand-300 transition group-hover:translate-x-0.5">
                  →
                </span>
              </button>
            )}

            {pendientes.length > 0 && (
              <>
                <p className="pt-1 text-sm font-medium text-noche-200">
                  {pendientes.length === 1
                    ? '1 correo espera tu respuesta'
                    : `${pendientes.length} correos esperan tu respuesta`}
                </p>
                <ul className="space-y-3">
                  {pendientes.slice(0, MAXIMO_EN_PORTADA).map((actualizacion) => (
                    <TarjetaCorreo
                      key={actualizacion.id}
                      actualizacion={actualizacion}
                      destacada
                      onResponder={() => setRespondiendo(actualizacion)}
                      onArchivar={() => void archivar(actualizacion)}
                    />
                  ))}
                </ul>
                {pendientes.length > MAXIMO_EN_PORTADA && (
                  <button
                    onClick={onIrRespuestas}
                    className="text-sm font-medium text-brand-300 transition hover:text-brand-200"
                  >
                    Ver los {pendientes.length - MAXIMO_EN_PORTADA} restantes →
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </section>

      {/* ──────────────────────────────  Cifras  ─────────────────────────── */}
      <section className="animate-aparecer">
        <h2 className="text-xl font-semibold tracking-tight text-white">Tu búsqueda</h2>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Metrica
            etiqueta="Sin revisar"
            valor={nuevas}
            tono="violeta"
            detalle="ofertas nuevas"
            onClick={() => onIrOfertas('nueva')}
          />
          <Metrica
            etiqueta="En curso"
            valor={activas}
            tono="ambar"
            detalle="postuladas y en proceso"
            onClick={() => onIrOfertas('postulada')}
          />
          <Metrica
            etiqueta="Entrevistas"
            valor={entrevistas}
            tono="verde"
            detalle="procesos avanzados"
            onClick={() => onIrOfertas('entrevista')}
          />
          <Metrica
            etiqueta="Pendientes"
            valor={pendientes.length}
            tono="rosa"
            detalle="correos por responder"
            onClick={onIrRespuestas}
          />
        </div>
      </section>

      <div className="animate-aparecer">
        <Embudo ofertas={ofertas} onSeleccionar={onIrOfertas} />
      </div>

      {ultimaSync && (
        <p className="text-center text-xs text-noche-600">
          Última sincronización: {ultimaSync.revisados} correos revisados ·{' '}
          {ultimaSync.ofertasNuevas} ofertas nuevas · {ultimaSync.actualizacionesNuevas}{' '}
          respuestas nuevas
        </p>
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
