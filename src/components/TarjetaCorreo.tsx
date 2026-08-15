import { useState } from 'react'
import { EtiquetaTipo } from '@/components/EtiquetaTipo'
import { RASGOS, type ActualizacionClasificada } from '@/lib/clasificacion'
import { fechaHora } from '@/lib/fechas'

interface Props {
  actualizacion: ActualizacionClasificada
  /** `undefined` en los correos de portal: no hay a quién responder. */
  onResponder?: () => void
  onArchivar: () => void
  /** Resalta la tarjeta cuando el correo espera acción tuya. */
  destacada?: boolean
}

/**
 * Un correo de la bandeja.
 *
 * El extracto se recorta a dos líneas y se despliega bajo demanda: con 24
 * correos en pantalla, mostrarlos enteros convierte la lista en un muro
 * ilegible en el que no se distingue lo urgente.
 */
export function TarjetaCorreo({
  actualizacion,
  onResponder,
  onArchivar,
  destacada = false,
}: Props) {
  const [desplegado, setDesplegado] = useState(false)
  const { respondible } = RASGOS[actualizacion.tipo]

  return (
    <li
      className={`cristal group animate-aparecer relative overflow-hidden p-4 transition duration-300 sm:p-5 ${
        destacada
          ? 'border-brand-400/25 shadow-halo'
          : 'hover:border-white/20 hover:bg-white/[0.06]'
      }`}
    >
      {/* Filo violeta a la izquierda: marca lo que espera por ti sin gritar. */}
      {destacada && (
        <span className="absolute inset-y-0 left-0 w-px bg-gradient-to-b from-transparent via-brand-400 to-transparent" />
      )}

      <div className="flex flex-wrap items-center gap-2">
        <EtiquetaTipo tipo={actualizacion.tipo} />
        {actualizacion.respondida && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/10 px-2.5 py-0.5 text-xs font-medium text-emerald-300 ring-1 ring-inset ring-emerald-400/25">
            ✓ Respondida
          </span>
        )}
        <span className="ml-auto text-xs tabular-nums text-noche-500">
          {fechaHora(actualizacion.fecha)}
        </span>
      </div>

      <h3 className="mt-3 font-medium leading-snug tracking-tight text-white">
        {actualizacion.asunto}
      </h3>
      <p className="mt-1 truncate text-sm text-noche-400">
        <span className="text-noche-300">{actualizacion.empresa}</span> ·{' '}
        {actualizacion.correoRemitente}
      </p>

      <p
        className={`mt-3 whitespace-pre-line text-sm leading-relaxed text-noche-300/90 ${
          desplegado ? '' : 'line-clamp-2'
        }`}
      >
        {actualizacion.extracto}
      </p>

      {/* Una sola fila también en el móvil: el texto del botón se acorta en vez
          de dejar «Archivar» descolgado en una segunda línea. */}
      <div className="mt-4 flex items-center gap-1.5">
        {respondible && onResponder && (
          <button onClick={onResponder} className="boton-principal min-w-0 px-3 py-2">
            <span aria-hidden>✦</span>
            <span className="truncate">
              {actualizacion.respondida ? 'Responder otra vez' : 'Responder'}
              <span className="hidden sm:inline">
                {actualizacion.respondida ? '' : ' con Gemini'}
              </span>
            </span>
          </button>
        )}

        <button
          onClick={() => setDesplegado(!desplegado)}
          className="shrink-0 rounded-lg px-2.5 py-2 text-sm font-medium text-noche-300 transition hover:bg-white/5 hover:text-white"
        >
          {desplegado ? 'Ver menos' : 'Ver correo'}
        </button>

        <button
          onClick={onArchivar}
          className="ml-auto shrink-0 rounded-lg px-2.5 py-2 text-sm font-medium text-noche-500 transition hover:bg-white/5 hover:text-noche-200"
        >
          {actualizacion.archivada ? 'Desarchivar' : 'Archivar'}
        </button>
      </div>

      {!respondible && (
        <p className="mt-3 text-xs text-noche-500">
          Aviso automático del portal: esa dirección no acepta respuestas.
        </p>
      )}
    </li>
  )
}
