import { useEffect, useRef, useState } from 'react'
import type { BorradorRespuesta, CVAlmacenado, PerfilEnvio } from '@/types'

export interface DatosEnvio {
  asunto: string
  cuerpo: string
  correoDestino: string
  perfil?: PerfilEnvio
}

interface Props {
  titulo: string
  /** Contexto que se muestra bajo el título (empresa, puesto, asunto original). */
  subtitulo: string
  /** Destinatario inicial. Si es editable, se muestra el campo. */
  correoDestino: string
  correoEditable: boolean
  /** CVs disponibles, para elegir cuál adjuntar. */
  cvs: CVAlmacenado[]
  /** `true` si adjuntar CV es obligatorio (postulación) o no (respuesta). */
  cvObligatorio: boolean
  /**
   * Nombre del CV adaptado a la oferta, si existe. Aparece como primera opción
   * y queda elegido por defecto: es el que mejor encaja con la oferta.
   */
  cvAdaptado?: string
  /**
   * Pide el borrador a la IA nada más abrir, sin esperar a que pulses nada.
   * Así el flujo normal se reduce a leer y enviar.
   */
  autoGenerar?: boolean
  onGenerar: (instrucciones: string) => Promise<BorradorRespuesta>
  onEnviar: (datos: DatosEnvio) => Promise<void>
  onCerrar: () => void
}

/**
 * Ventana para revisar y enviar un correo.
 *
 * El borrador de la IA siempre pasa por aquí antes de salir: nada se envía sin
 * que lo hayas leído y aceptado.
 */
export function CompositorCorreo({
  titulo,
  subtitulo,
  correoDestino: destinoInicial,
  correoEditable,
  cvs,
  cvObligatorio,
  cvAdaptado,
  autoGenerar = false,
  onGenerar,
  onEnviar,
  onCerrar,
}: Props) {
  const disponibles = cvs.filter((cv) => cv.archivo !== null)

  const [correoDestino, setCorreoDestino] = useState(destinoInicial)
  const [asunto, setAsunto] = useState('')
  const [cuerpo, setCuerpo] = useState('')
  const [instrucciones, setInstrucciones] = useState('')
  const [perfil, setPerfil] = useState<PerfilEnvio | ''>(
    cvAdaptado ? 'adaptado' : cvObligatorio ? (disponibles[0]?.perfil ?? '') : '',
  )
  const [generando, setGenerando] = useState(autoGenerar)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const generar = async (texto = instrucciones) => {
    setGenerando(true)
    setError(null)
    try {
      const borrador = await onGenerar(texto)
      setAsunto(borrador.asunto)
      setCuerpo(borrador.cuerpo)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo generar el borrador')
    } finally {
      setGenerando(false)
    }
  }

  // Cada llamada a la IA se paga, así que el borrador automático se dispara
  // una sola vez: el ref sobrevive al doble montaje de StrictMode en desarrollo.
  const yaGenerado = useRef(false)
  useEffect(() => {
    if (!autoGenerar || yaGenerado.current) return
    yaGenerado.current = true
    void generar('')
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al montar
  }, [autoGenerar])

  // Cerrar con Escape, y bloquear el scroll del fondo mientras está abierto:
  // en el móvil, sin esto, el dedo arrastra la página de debajo.
  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCerrar()
    }
    document.addEventListener('keydown', alPulsar)
    const overflowPrevio = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', alPulsar)
      document.body.style.overflow = overflowPrevio
    }
  }, [onCerrar])

  const enviar = async () => {
    setEnviando(true)
    setError(null)
    try {
      await onEnviar({
        asunto,
        cuerpo,
        correoDestino,
        perfil: perfil === '' ? undefined : perfil,
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo enviar')
      setEnviando(false)
    }
  }

  const hayBorrador = asunto.trim() !== '' || cuerpo.trim() !== ''
  const faltaCV = cvObligatorio && perfil === ''
  const puedeEnviar =
    asunto.trim() !== '' && cuerpo.trim() !== '' && correoDestino.trim() !== '' && !faltaCV

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-noche-950/80 backdrop-blur-sm sm:p-4"
    >
      <div className="animate-aparecer my-0 w-full max-w-2xl border-white/10 bg-noche-900/95 shadow-2xl backdrop-blur-xl sm:my-8 sm:rounded-3xl sm:border">
        <header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-white/10 bg-noche-900/95 px-4 py-4 backdrop-blur-xl sm:rounded-t-3xl sm:px-6">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-white">{titulo}</h2>
            <p className="mt-0.5 truncate text-sm text-noche-400">{subtitulo}</p>
          </div>
          <button
            onClick={onCerrar}
            className="shrink-0 rounded-lg p-2 text-noche-400 transition hover:bg-white/5 hover:text-white"
            aria-label="Cerrar"
          >
            ✕
          </button>
        </header>

        <div className="space-y-5 px-4 py-5 sm:px-6">
          {/* ────────────  Panel de IA  ──────────── */}
          <div className="relative overflow-hidden rounded-2xl border border-brand-400/25 bg-gradient-to-br from-brand-500/15 via-fuchsia-500/10 to-transparent p-4">
            <label className="block">
              <span className="mb-2 flex items-center gap-2 text-sm font-medium text-brand-100">
                <span aria-hidden>✦</span>
                {hayBorrador
                  ? '¿Quieres cambiar algo? Díselo y lo reescribe'
                  : '¿Algo que quieras añadir? (opcional)'}
              </span>
              <input
                className="campo"
                value={instrucciones}
                onChange={(e) => setInstrucciones(e.target.value)}
                placeholder={
                  hayBorrador
                    ? 'Ej. más corto y menciona que puedo empezar ya'
                    : 'Ej. menciona que puedo empezar en dos semanas'
                }
              />
            </label>
            <button
              onClick={() => void generar()}
              disabled={generando}
              className="boton-principal mt-3 px-3.5 py-2"
            >
              {generando && (
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
              )}
              {generando
                ? 'Redactando…'
                : hayBorrador
                  ? 'Rehacer con IA'
                  : 'Redactar con IA'}
            </button>
          </div>

          {correoEditable && (
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-noche-200">Para</span>
              <input
                className="campo"
                type="email"
                value={correoDestino}
                onChange={(e) => setCorreoDestino(e.target.value)}
                placeholder="rrhh@empresa.com"
              />
            </label>
          )}

          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-noche-200">Asunto</span>
            <input
              className="campo"
              value={asunto}
              onChange={(e) => setAsunto(e.target.value)}
              placeholder={generando ? 'La IA está pensando el asunto…' : 'Asunto del correo'}
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-noche-200">Mensaje</span>
            <div className="relative">
              <textarea
                className="campo min-h-64 resize-y font-sans leading-relaxed"
                value={cuerpo}
                onChange={(e) => setCuerpo(e.target.value)}
                placeholder={
                  generando
                    ? ''
                    : 'Escribe el mensaje, o pulsa «Redactar con IA» aquí arriba'
                }
              />
              {generando && !cuerpo && (
                <div className="pointer-events-none absolute inset-0 flex flex-col justify-start gap-2.5 p-4">
                  {[10, 11, 9, 12, 7].map((ancho, indice) => (
                    <span
                      key={indice}
                      className="animate-respirar h-3 rounded-full bg-white/10"
                      style={{
                        width: `${ancho * 8}%`,
                        animationDelay: `${indice * 120}ms`,
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          </label>

          <fieldset>
            <legend className="mb-2 text-sm font-medium text-noche-200">
              CV adjunto {cvObligatorio ? '' : '(opcional)'}
            </legend>

            {disponibles.length === 0 && !cvAdaptado ? (
              <p className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2.5 text-sm text-amber-200">
                No hay ningún CV subido. Añade tus archivos en{' '}
                <code className="font-mono text-xs">assets/cv/</code> y vuelve a desplegar.
              </p>
            ) : (
              <div className="grid gap-2">
                {cvAdaptado && (
                  <OpcionCV
                    activa={perfil === 'adaptado'}
                    onSelect={() => setPerfil('adaptado')}
                    titulo="CV adaptado a esta oferta"
                    detalle={cvAdaptado}
                  />
                )}
                {!cvObligatorio && (
                  <OpcionCV
                    activa={perfil === ''}
                    onSelect={() => setPerfil('')}
                    titulo="Sin adjunto"
                  />
                )}
                {disponibles.map((cv) => (
                  <OpcionCV
                    key={cv.perfil}
                    activa={perfil === cv.perfil}
                    onSelect={() => setPerfil(cv.perfil)}
                    titulo={cv.descripcion}
                    detalle={cv.archivo ?? undefined}
                  />
                ))}
              </div>
            )}
          </fieldset>

          {error && (
            <p className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200">
              {error}
            </p>
          )}
        </div>

        <footer className="sticky bottom-0 flex flex-col-reverse gap-2 border-t border-white/10 bg-noche-900/95 px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-xl sm:flex-row sm:justify-end sm:rounded-b-3xl sm:px-6">
          <button onClick={onCerrar} className="boton-suave">
            Cancelar
          </button>
          <button
            onClick={() => void enviar()}
            disabled={!puedeEnviar || enviando}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-emerald-900/40 transition hover:from-emerald-500 hover:to-teal-500 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100"
          >
            {enviando ? 'Enviando…' : 'Aprobar y enviar'}
          </button>
        </footer>
      </div>
    </div>
  )
}

/** Opción de CV con aspecto de tarjeta: en el móvil un radio suelto es diminuto. */
function OpcionCV({
  activa,
  onSelect,
  titulo,
  detalle,
}: {
  activa: boolean
  onSelect: () => void
  titulo: string
  detalle?: string
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left text-sm transition ${
        activa
          ? 'border-brand-400/50 bg-brand-500/10 text-white'
          : 'border-white/10 bg-white/[0.03] text-noche-300 hover:border-white/20 hover:bg-white/[0.06]'
      }`}
    >
      <span
        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
          activa ? 'border-brand-400 bg-brand-500' : 'border-noche-500'
        }`}
      >
        {activa && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
      </span>
      <span className="min-w-0">
        <span className="block truncate">{titulo}</span>
        {detalle && (
          <span className="block truncate text-xs text-noche-500">{detalle}</span>
        )}
      </span>
    </button>
  )
}
