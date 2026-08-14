import { useState } from 'react'
import type { BorradorRespuesta, CVAlmacenado, PerfilCV } from '@/types'

const input =
  'w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500'

export interface DatosEnvio {
  asunto: string
  cuerpo: string
  correoDestino: string
  perfil?: PerfilCV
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
  onGenerar: (instrucciones: string) => Promise<BorradorRespuesta>
  onEnviar: (datos: DatosEnvio) => Promise<void>
  onCerrar: () => void
}

/**
 * Ventana para revisar y enviar un correo.
 *
 * El borrador de Gemini siempre pasa por aquí antes de salir: nada se envía sin
 * que lo hayas leído y aceptado.
 */
export function CompositorCorreo({
  titulo,
  subtitulo,
  correoDestino: destinoInicial,
  correoEditable,
  cvs,
  cvObligatorio,
  onGenerar,
  onEnviar,
  onCerrar,
}: Props) {
  const disponibles = cvs.filter((cv) => cv.archivo !== null)

  const [correoDestino, setCorreoDestino] = useState(destinoInicial)
  const [asunto, setAsunto] = useState('')
  const [cuerpo, setCuerpo] = useState('')
  const [instrucciones, setInstrucciones] = useState('')
  const [perfil, setPerfil] = useState<PerfilCV | ''>(
    cvObligatorio ? (disponibles[0]?.perfil ?? '') : '',
  )
  const [generando, setGenerando] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const generar = async () => {
    setGenerando(true)
    setError(null)
    try {
      const borrador = await onGenerar(instrucciones)
      setAsunto(borrador.asunto)
      setCuerpo(borrador.cuerpo)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo generar el borrador')
    } finally {
      setGenerando(false)
    }
  }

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

  const faltaCV = cvObligatorio && perfil === ''
  const puedeEnviar =
    asunto.trim() !== '' && cuerpo.trim() !== '' && correoDestino.trim() !== '' && !faltaCV

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-gray-900/50 p-4">
      <div className="my-8 w-full max-w-2xl rounded-lg bg-white shadow-xl">
        <header className="flex items-start justify-between border-b border-gray-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-gray-900">{titulo}</h2>
            <p className="mt-0.5 text-sm text-gray-600">{subtitulo}</p>
          </div>
          <button
            onClick={onCerrar}
            className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
            aria-label="Cerrar"
          >
            ✕
          </button>
        </header>

        <div className="space-y-4 px-6 py-5">
          <div className="rounded-md border border-brand-200 bg-brand-50 p-4">
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-brand-900">
                ¿Algo que quieras añadir? (opcional)
              </span>
              <input
                className={input}
                value={instrucciones}
                onChange={(e) => setInstrucciones(e.target.value)}
                placeholder="Ej. menciona que puedo empezar en dos semanas"
              />
            </label>
            <button
              onClick={() => void generar()}
              disabled={generando}
              className="mt-3 rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {generando ? 'Redactando…' : 'Redactar con Gemini'}
            </button>
          </div>

          {correoEditable && (
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-gray-700">Para</span>
              <input
                className={input}
                type="email"
                value={correoDestino}
                onChange={(e) => setCorreoDestino(e.target.value)}
                placeholder="rrhh@empresa.com"
              />
            </label>
          )}

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700">Asunto</span>
            <input
              className={input}
              value={asunto}
              onChange={(e) => setAsunto(e.target.value)}
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-700">Mensaje</span>
            <textarea
              className={`${input} min-h-56 font-sans`}
              value={cuerpo}
              onChange={(e) => setCuerpo(e.target.value)}
            />
          </label>

          <fieldset>
            <legend className="mb-1 text-sm font-medium text-gray-700">
              CV adjunto {cvObligatorio ? '' : '(opcional)'}
            </legend>

            {disponibles.length === 0 ? (
              <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                No hay ningún CV subido. Añade tus archivos en{' '}
                <code className="font-mono text-xs">assets/cv/</code> y vuelve a desplegar.
              </p>
            ) : (
              <div className="space-y-1.5">
                {!cvObligatorio && (
                  <label className="flex items-center gap-2 text-sm text-gray-700">
                    <input
                      type="radio"
                      name="perfil"
                      checked={perfil === ''}
                      onChange={() => setPerfil('')}
                    />
                    Sin adjunto
                  </label>
                )}
                {disponibles.map((cv) => (
                  <label
                    key={cv.perfil}
                    className="flex items-center gap-2 text-sm text-gray-700"
                  >
                    <input
                      type="radio"
                      name="perfil"
                      checked={perfil === cv.perfil}
                      onChange={() => setPerfil(cv.perfil)}
                    />
                    <span>
                      {cv.descripcion}{' '}
                      <span className="text-gray-400">({cv.archivo})</span>
                    </span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>

          {error && (
            <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}
        </div>

        <footer className="flex justify-end gap-2 border-t border-gray-200 px-6 py-4">
          <button
            onClick={onCerrar}
            className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Cancelar
          </button>
          <button
            onClick={() => void enviar()}
            disabled={!puedeEnviar || enviando}
            className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {enviando ? 'Enviando…' : 'Enviar correo'}
          </button>
        </footer>
      </div>
    </div>
  )
}
