import { useCallback, useEffect, useRef, useState } from 'react'
import { CompositorCorreo, type DatosEnvio } from '@/components/CompositorCorreo'
import { DetallesOferta } from '@/components/DetallesOferta'
import * as api from '@/lib/api'
import { enlaceBusqueda, enlaceCorreo } from '@/lib/enlaces'
import { correosEnTexto } from '@shared/correos'
import type { CVAlmacenado, CVEstructurado, ItemCV, Oferta, Pregunta } from '@/types'

type Paso = 'oferta' | 'cv' | 'preguntas' | 'enviar'

const PASOS: { valor: Paso; texto: string }[] = [
  { valor: 'oferta', texto: '1 · Oferta' },
  { valor: 'cv', texto: '2 · CV' },
  { valor: 'preguntas', texto: '3 · Preguntas' },
  { valor: 'enviar', texto: '4 · Enviar' },
]

/** Operación en curso, para deshabilitar botones y mostrar el estado. */
type Ocupado = 'cargando' | 'descripcion' | 'cv' | 'respuestas' | 'pdf' | 'portal' | null

interface Props {
  oferta: Oferta
  cvs: CVAlmacenado[]
  onCambio: () => void
  onCerrar: () => void
}

const mensajeDe = (e: unknown, porDefecto: string): string =>
  e instanceof Error ? e.message : porDefecto

/**
 * Prepara la postulación a una oferta en cuatro pasos: descripción de la
 * oferta, CV adaptado con IA (editable), respuestas a las preguntas del
 * formulario (editables) y envío por correo o en el portal.
 *
 * Todo lo que editas se guarda solo, así que puedes cerrar y seguir después.
 */
export function PanelPostulacion({ oferta, cvs, onCambio, onCerrar }: Props) {
  const [paso, setPaso] = useState<Paso>('oferta')
  const [ocupado, setOcupado] = useState<Ocupado>('cargando')
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  const [descripcion, setDescripcion] = useState('')
  const [cv, setCv] = useState<CVEstructurado | null>(null)
  const [preguntas, setPreguntas] = useState<Pregunta[]>([])
  const [estadoGuardado, setEstadoGuardado] = useState<'guardado' | 'pendiente' | 'guardando'>(
    'guardado',
  )

  const [instruccionesCV, setInstruccionesCV] = useState('')
  const [nuevasPreguntas, setNuevasPreguntas] = useState('')
  const [instruccionesRespuestas, setInstruccionesRespuestas] = useState('')
  const [componiendo, setComponiendo] = useState(false)

  /** Cambios sin guardar; el temporizador los manda al servidor. */
  const pendiente = useRef<{ descripcion?: string; cv?: CVEstructurado | null; preguntas?: Pregunta[] }>(
    {},
  )
  const temporizador = useRef<number | undefined>(undefined)

  const guardarAhora = useCallback(async () => {
    window.clearTimeout(temporizador.current)
    const cambios = pendiente.current
    if (Object.keys(cambios).length === 0) return
    pendiente.current = {}
    setEstadoGuardado('guardando')
    try {
      await api.guardarPreparacion(oferta.id, cambios)
      setEstadoGuardado('guardado')
    } catch (e) {
      // Se devuelven a la cola para no perderlos en el siguiente intento.
      pendiente.current = { ...cambios, ...pendiente.current }
      setEstadoGuardado('pendiente')
      setError(mensajeDe(e, 'No se pudo guardar'))
    }
  }, [oferta.id])

  const programarGuardado = (cambios: typeof pendiente.current) => {
    pendiente.current = { ...pendiente.current, ...cambios }
    setEstadoGuardado('pendiente')
    window.clearTimeout(temporizador.current)
    temporizador.current = window.setTimeout(() => void guardarAhora(), 900)
  }

  const cambiarDescripcion = (texto: string) => {
    setDescripcion(texto)
    programarGuardado({ descripcion: texto })
  }
  const cambiarCV = (nuevo: CVEstructurado | null) => {
    setCv(nuevo)
    programarGuardado({ cv: nuevo })
  }
  const cambiarPreguntas = (lista: Pregunta[]) => {
    setPreguntas(lista)
    programarGuardado({ preguntas: lista })
  }

  /** Ejecuta una operación con el servidor mostrando su estado y su error. */
  const ejecutar = async (que: Exclude<Ocupado, null>, accion: () => Promise<void>) => {
    setOcupado(que)
    setError(null)
    setAviso(null)
    try {
      await guardarAhora()
      await accion()
    } catch (e) {
      setError(mensajeDe(e, 'Algo falló'))
    } finally {
      setOcupado(null)
    }
  }

  const leerDescripcion = () =>
    ejecutar('descripcion', async () => {
      const p = await api.leerDescripcionOferta(oferta.id)
      setDescripcion(p.descripcion)
    })

  // Al abrir: se carga lo guardado y, si aún no hay descripción, se intenta
  // leerla del enlace (salvo LinkedIn, que exige iniciar sesión).
  const cargado = useRef(false)
  useEffect(() => {
    if (cargado.current) return
    cargado.current = true
    void (async () => {
      try {
        const p = await api.getPreparacion(oferta.id)
        setDescripcion(p.descripcion)
        setCv(p.cv)
        setPreguntas(p.preguntas)
        setOcupado(null)
        if (!p.descripcion && oferta.url && oferta.fuente !== 'LinkedIn') {
          setOcupado('descripcion')
          try {
            const leida = await api.leerDescripcionOferta(oferta.id)
            setDescripcion(leida.descripcion)
          } catch {
            setAviso('No se pudo leer la oferta automáticamente: ábrela y pega aquí la descripción.')
          } finally {
            setOcupado(null)
          }
        }
      } catch (e) {
        setError(mensajeDe(e, 'No se pudo cargar la preparación'))
        setOcupado(null)
      }
    })()
  }, [oferta.id, oferta.url, oferta.fuente])

  // Al cerrar se guarda lo pendiente y se refresca la lista (marca «CV adaptado»).
  const cerrar = useCallback(() => {
    void guardarAhora().finally(onCambio)
    onCerrar()
  }, [guardarAhora, onCambio, onCerrar])

  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !componiendo) cerrar()
    }
    document.addEventListener('keydown', alPulsar)
    const overflowPrevio = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', alPulsar)
      document.body.style.overflow = overflowPrevio
    }
  }, [cerrar, componiendo])

  /* ------------------------------ Acciones IA ----------------------------- */

  const adaptar = () =>
    ejecutar('cv', async () => {
      const p = await api.adaptarCV(oferta.id, instruccionesCV)
      setCv(p.cv)
      setAviso('CV adaptado. Revísalo y corrige lo que quieras: se guarda solo.')
    })

  const usarBase = () =>
    ejecutar('cv', async () => {
      cambiarCV(await api.getCVBase(oferta.id))
    })

  const descargarPDF = () => ejecutar('pdf', () => api.descargarCVAdaptado(oferta.id))

  const responder = (lista: string[]) =>
    ejecutar('respuestas', async () => {
      const p = await api.responderPreguntas(oferta.id, lista, instruccionesRespuestas)
      setPreguntas(p.preguntas)
      setNuevasPreguntas('')
    })

  const preguntasPegadas = nuevasPreguntas
    .split('\n')
    .map((linea) => linea.replace(/^\s*(\d+[.)-]|[-•*])\s*/, '').trim())
    .filter(Boolean)

  /* -------------------------------- Envío --------------------------------- */

  const postulePorPortal = () =>
    ejecutar('portal', async () => {
      await api.patchOferta(oferta.id, {
        estado: 'postulada',
        ...(cv ? { perfilEnviado: 'adaptado' as const } : {}),
      })
      onCambio()
      setAviso('Marcada como postulada.')
    })

  const enviarCorreo = async (datos: DatosEnvio) => {
    if (!datos.perfil) throw new Error('Elige qué CV adjuntar')
    await guardarAhora()
    await api.postular({
      ofertaId: oferta.id,
      perfil: datos.perfil,
      correoDestino: datos.correoDestino,
      asunto: datos.asunto,
      cuerpo: datos.cuerpo,
    })
    setComponiendo(false)
    onCambio()
    onCerrar()
  }

  /* -------------------------------- Vista --------------------------------- */

  const cargando = ocupado === 'cargando'
  const correoDeLaOferta = oferta.correoContacto ?? correosEnTexto(descripcion)[0]

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Preparar postulación"
      className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-noche-950/80 backdrop-blur-sm sm:p-4"
    >
      <div className="animate-aparecer w-full max-w-3xl border-white/10 bg-noche-900/95 shadow-2xl backdrop-blur-xl sm:my-8 sm:rounded-3xl sm:border">
        <header className="sticky top-0 z-10 border-b border-white/10 bg-noche-900/95 px-4 pt-4 backdrop-blur-xl sm:rounded-t-3xl sm:px-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-base font-semibold tracking-tight text-white">
                {oferta.puesto}
              </h2>
              <div className="mt-1">
                <DetallesOferta oferta={oferta} compacto />
              </div>
              <p className="mt-1 text-xs text-noche-500">
                {oferta.fuente}
                <span className="ml-2">
                  {estadoGuardado === 'guardado'
                    ? '✓ guardado'
                    : estadoGuardado === 'guardando'
                      ? 'guardando…'
                      : 'cambios sin guardar'}
                </span>
              </p>
            </div>
            <button
              onClick={cerrar}
              className="shrink-0 rounded-lg p-2 text-noche-400 transition hover:bg-white/5 hover:text-white"
              aria-label="Cerrar"
            >
              ✕
            </button>
          </div>
          <EnlacesOferta oferta={oferta} />
          <nav className="mt-3 flex gap-1 overflow-x-auto" aria-label="Pasos">
            {PASOS.map(({ valor, texto }) => (
              <button
                key={valor}
                onClick={() => setPaso(valor)}
                className={`whitespace-nowrap rounded-t-xl border-b-2 px-3 py-2 text-sm transition ${
                  paso === valor
                    ? 'border-brand-400 text-white'
                    : 'border-transparent text-noche-400 hover:text-noche-200'
                }`}
              >
                {texto}
                {valor === 'cv' && cv && <span className="ml-1 text-emerald-300">✓</span>}
                {valor === 'preguntas' && preguntas.length > 0 && (
                  <span className="ml-1 text-xs text-noche-500">({preguntas.length})</span>
                )}
              </button>
            ))}
          </nav>
        </header>

        <div className="space-y-4 px-4 py-5 sm:px-6">
          {error && <Mensaje tipo="error">{error}</Mensaje>}
          {aviso && <Mensaje tipo="aviso">{aviso}</Mensaje>}

          {cargando ? (
            <p className="py-10 text-center text-sm text-noche-400">Cargando…</p>
          ) : paso === 'oferta' ? (
            <section className="space-y-3">
              <p className="text-sm text-noche-300">
                La IA adapta tu CV y tus respuestas a partir de esta descripción. Cuanto más
                completa, mejor.
              </p>
              <div className="flex flex-wrap gap-2">
                <a
                  href={oferta.url ?? enlaceBusqueda(oferta)}
                  target="_blank"
                  rel="noreferrer"
                  className="boton-suave"
                >
                  {oferta.url ? 'Abrir la oferta ↗' : 'Buscar la oferta ↗'}
                </a>
                {oferta.url && oferta.fuente !== 'LinkedIn' && (
                  <button
                    onClick={() => void leerDescripcion()}
                    disabled={ocupado !== null}
                    className="boton-suave"
                  >
                    {ocupado === 'descripcion' ? 'Leyendo…' : 'Leer de la web otra vez'}
                  </button>
                )}
              </div>
              <textarea
                className="campo min-h-72 resize-y text-sm leading-relaxed"
                value={descripcion}
                onChange={(e) => cambiarDescripcion(e.target.value)}
                placeholder={
                  ocupado === 'descripcion'
                    ? 'Leyendo la oferta…'
                    : 'Pega aquí la descripción completa de la oferta (funciones, requisitos, beneficios).'
                }
              />
              <div className="flex justify-end">
                <button onClick={() => setPaso('cv')} className="boton-principal px-4 py-2">
                  Siguiente: CV →
                </button>
              </div>
            </section>
          ) : paso === 'cv' ? (
            <section className="space-y-4">
              <PanelIA
                etiqueta={
                  cv
                    ? '¿Quieres otro enfoque? Díselo y vuelve a adaptarlo'
                    : 'Adapta tu CV a esta oferta (opcional: añade indicaciones)'
                }
                valor={instruccionesCV}
                onCambio={setInstruccionesCV}
                placeholder="Ej. destaca más la parte de .NET y SQL Server"
                boton={cv ? 'Rehacer con IA' : 'Adaptar con IA'}
                trabajando={ocupado === 'cv'}
                textoTrabajando="Adaptando… (los modelos gratis tardan hasta un minuto)"
                deshabilitado={ocupado !== null}
                onPulsar={() => void adaptar()}
              />
              {!descripcion.trim() && (
                <Mensaje tipo="aviso">
                  No hay descripción de la oferta: la IA solo verá el puesto y la empresa. Pégala en
                  el paso 1 para un resultado mucho mejor.
                </Mensaje>
              )}

              {cv ? (
                <>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => void descargarPDF()}
                      disabled={ocupado !== null}
                      className="boton-suave"
                    >
                      {ocupado === 'pdf' ? 'Generando…' : '⇩ Descargar PDF'}
                    </button>
                    <button
                      onClick={() => void usarBase()}
                      disabled={ocupado !== null}
                      className="boton-suave"
                    >
                      Volver a mi CV original
                    </button>
                  </div>
                  <EditorCV cv={cv} onCambio={cambiarCV} />
                </>
              ) : (
                <p className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-sm text-noche-400">
                  Aún no hay CV adaptado. Pulsa «Adaptar con IA», o{' '}
                  <button
                    onClick={() => void usarBase()}
                    className="text-brand-300 underline-offset-2 hover:underline"
                  >
                    empieza desde tu CV original
                  </button>{' '}
                  y edítalo a mano.
                </p>
              )}
            </section>
          ) : paso === 'preguntas' ? (
            <section className="space-y-4">
              <p className="text-sm text-noche-300">
                Pega las preguntas o pasos que te pide la postulación (una por línea). La IA redacta
                cada respuesta con tu CV y tu perfil; luego las corriges y las copias al formulario.
              </p>
              <textarea
                className="campo min-h-28 resize-y text-sm"
                value={nuevasPreguntas}
                onChange={(e) => setNuevasPreguntas(e.target.value)}
                placeholder={
                  '¿Por qué quieres trabajar con nosotros?\n¿Cuántos años de experiencia tienes con Angular?\n¿Cuál es tu pretensión salarial?'
                }
              />
              <PanelIA
                etiqueta="Indicaciones para las respuestas (opcional)"
                valor={instruccionesRespuestas}
                onCambio={setInstruccionesRespuestas}
                placeholder="Ej. respuestas cortas; disponibilidad inmediata"
                boton={`Responder ${preguntasPegadas.length || ''} con IA`}
                trabajando={ocupado === 'respuestas'}
                textoTrabajando="Redactando respuestas…"
                deshabilitado={ocupado !== null || preguntasPegadas.length === 0}
                onPulsar={() => void responder(preguntasPegadas)}
              />

              {preguntas.length > 0 && (
                <ul className="space-y-3">
                  {preguntas.map((p, indice) => (
                    <li key={indice} className="cristal space-y-2 p-3.5">
                      <input
                        className="campo text-sm font-medium"
                        value={p.pregunta}
                        onChange={(e) =>
                          cambiarPreguntas(
                            preguntas.map((x, i) =>
                              i === indice ? { ...x, pregunta: e.target.value } : x,
                            ),
                          )
                        }
                      />
                      <textarea
                        className="campo min-h-24 resize-y text-sm leading-relaxed"
                        value={p.respuesta}
                        onChange={(e) =>
                          cambiarPreguntas(
                            preguntas.map((x, i) =>
                              i === indice ? { ...x, respuesta: e.target.value } : x,
                            ),
                          )
                        }
                        placeholder="Tu respuesta"
                      />
                      <div className="flex flex-wrap gap-2">
                        <BotonCopiar texto={p.respuesta} />
                        <button
                          onClick={() => void responder([p.pregunta])}
                          disabled={ocupado !== null}
                          className="boton-suave px-3 py-1.5 text-xs"
                        >
                          Rehacer con IA
                        </button>
                        <button
                          onClick={() => cambiarPreguntas(preguntas.filter((_, i) => i !== indice))}
                          className="ml-auto rounded-lg px-3 py-1.5 text-xs text-rose-300/80 transition hover:bg-rose-500/10"
                        >
                          Eliminar
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : (
            <section className="grid gap-3 sm:grid-cols-2">
              <p className="text-sm text-noche-300 sm:col-span-2">
                {correoDeLaOferta ? (
                  <>
                    Esta oferta deja un correo de contacto:{' '}
                    <strong className="text-white">{correoDeLaOferta}</strong>. Lo más directo es
                    enviarle tu CV por correo.
                  </>
                ) : (
                  <>
                    La descripción no deja ningún correo: se postula en {oferta.fuente}. Ábrela con
                    la extensión de Chrome y rellenará las preguntas y adjuntará tu CV.
                  </>
                )}
              </p>
              <div className="cristal flex flex-col gap-3 p-4">
                <h3 className="font-medium text-white">Enviar por correo</h3>
                <p className="flex-1 text-sm text-noche-400">
                  La IA redacta el correo y adjunta {cv ? 'tu CV adaptado' : 'el CV que elijas'}.
                  Lo revisas antes de que salga.
                </p>
                <button onClick={() => setComponiendo(true)} className="boton-principal px-4 py-2">
                  ✦ Redactar correo
                </button>
              </div>
              <div className="cristal flex flex-col gap-3 p-4">
                <h3 className="font-medium text-white">Postular en el portal</h3>
                <p className="flex-1 text-sm text-noche-400">
                  Descarga el PDF, ábrelo en {oferta.fuente}, sube el CV y pega las respuestas del
                  paso 3. Al terminar, márcala como postulada.
                </p>
                <div className="flex flex-wrap gap-2">
                  {cv && (
                    <button
                      onClick={() => void descargarPDF()}
                      disabled={ocupado !== null}
                      className="boton-suave"
                    >
                      {ocupado === 'pdf' ? 'Generando…' : '⇩ PDF'}
                    </button>
                  )}
                  <a
                    href={oferta.url ?? enlaceBusqueda(oferta)}
                    target="_blank"
                    rel="noreferrer"
                    className="boton-suave"
                  >
                    {oferta.url ? 'Abrir ↗' : 'Buscar ↗'}
                  </a>
                  <button
                    onClick={() => void postulePorPortal()}
                    disabled={ocupado !== null || oferta.estado === 'postulada'}
                    className="boton-suave"
                  >
                    {oferta.estado === 'postulada' ? '✓ Postulada' : 'Ya postulé'}
                  </button>
                </div>
              </div>
            </section>
          )}
        </div>
      </div>

      {componiendo && (
        <CompositorCorreo
          titulo="Postular por correo"
          subtitulo={`${oferta.puesto} — ${oferta.empresa}`}
          correoDestino={correoDeLaOferta ?? ''}
          correoEditable
          cvs={cvs}
          cvObligatorio
          cvAdaptado={cv ? `PDF generado para ${oferta.empresa}` : undefined}
          autoGenerar
          onGenerar={(instrucciones) => api.generarBorradorPostulacion(oferta.id, instrucciones)}
          onEnviar={enviarCorreo}
          onCerrar={() => setComponiendo(false)}
        />
      )}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/*                               Piezas pequeñas                              */
/* -------------------------------------------------------------------------- */

/** Enlaces siempre visibles en la cabecera, para no perder de vista la oferta. */
function EnlacesOferta({ oferta }: { oferta: Oferta }) {
  return (
    <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {oferta.url ? (
        <a
          href={oferta.url}
          target="_blank"
          rel="noreferrer"
          className="max-w-full truncate font-medium text-brand-300 transition hover:text-brand-200"
          title={oferta.url}
        >
          🔗 Ver oferta en {oferta.fuente} ↗
        </a>
      ) : (
        <a
          href={enlaceBusqueda(oferta)}
          target="_blank"
          rel="noreferrer"
          className="font-medium text-brand-300 transition hover:text-brand-200"
        >
          🔍 Sin enlace directo: buscarla en{' '}
          {oferta.fuente === 'otro' ? 'Google' : oferta.fuente} ↗
        </a>
      )}
      <a
        href={enlaceCorreo(oferta)}
        target="_blank"
        rel="noreferrer"
        className="text-noche-400 transition hover:text-noche-200"
      >
        ✉ Correo de la alerta ↗
      </a>
    </p>
  )
}

function Mensaje({ tipo, children }: { tipo: 'error' | 'aviso'; children: React.ReactNode }) {
  return (
    <p
      className={`rounded-xl border px-3.5 py-2.5 text-sm ${
        tipo === 'error'
          ? 'border-rose-400/25 bg-rose-500/10 text-rose-200'
          : 'border-amber-400/25 bg-amber-500/10 text-amber-200'
      }`}
    >
      {children}
    </p>
  )
}

function PanelIA(props: {
  etiqueta: string
  valor: string
  onCambio: (valor: string) => void
  placeholder: string
  boton: string
  trabajando: boolean
  textoTrabajando: string
  deshabilitado: boolean
  onPulsar: () => void
}) {
  return (
    <div className="rounded-2xl border border-brand-400/25 bg-gradient-to-br from-brand-500/15 via-fuchsia-500/10 to-transparent p-4">
      <label className="block">
        <span className="mb-2 flex items-center gap-2 text-sm font-medium text-brand-100">
          <span aria-hidden>✦</span>
          {props.etiqueta}
        </span>
        <input
          className="campo"
          value={props.valor}
          onChange={(e) => props.onCambio(e.target.value)}
          placeholder={props.placeholder}
        />
      </label>
      <button
        onClick={props.onPulsar}
        disabled={props.deshabilitado}
        className="boton-principal mt-3 px-3.5 py-2"
      >
        {props.trabajando && (
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
        )}
        {props.trabajando ? props.textoTrabajando : props.boton}
      </button>
    </div>
  )
}

function BotonCopiar({ texto }: { texto: string }) {
  const [copiado, setCopiado] = useState(false)
  return (
    <button
      onClick={() =>
        void navigator.clipboard.writeText(texto).then(() => {
          setCopiado(true)
          window.setTimeout(() => setCopiado(false), 1500)
        })
      }
      disabled={!texto.trim()}
      className="boton-suave px-3 py-1.5 text-xs"
    >
      {copiado ? '✓ Copiado' : 'Copiar'}
    </button>
  )
}

/* -------------------------------------------------------------------------- */
/*                                 Editor de CV                               */
/* -------------------------------------------------------------------------- */

function EditorCV({
  cv,
  onCambio,
}: {
  cv: CVEstructurado
  onCambio: (cv: CVEstructurado) => void
}) {
  const cambiarItem = (s: number, i: number, cambios: Partial<ItemCV>) =>
    onCambio({
      ...cv,
      secciones: cv.secciones.map((seccion, si) =>
        si !== s
          ? seccion
          : {
              ...seccion,
              items: seccion.items.map((item, ii) => (ii === i ? { ...item, ...cambios } : item)),
            },
      ),
    })

  const moverItem = (s: number, i: number, hacia: -1 | 1) =>
    onCambio({
      ...cv,
      secciones: cv.secciones.map((seccion, si) => {
        if (si !== s) return seccion
        const items = [...seccion.items]
        const destino = i + hacia
        if (destino < 0 || destino >= items.length) return seccion
        ;[items[i], items[destino]] = [items[destino], items[i]]
        return { ...seccion, items }
      }),
    })

  const quitarItem = (s: number, i: number) =>
    onCambio({
      ...cv,
      secciones: cv.secciones.map((seccion, si) =>
        si !== s ? seccion : { ...seccion, items: seccion.items.filter((_, ii) => ii !== i) },
      ),
    })

  return (
    <div className="space-y-5">
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-noche-200">Perfil</span>
        <textarea
          className="campo min-h-32 resize-y text-sm leading-relaxed"
          value={cv.resumen}
          onChange={(e) => onCambio({ ...cv, resumen: e.target.value })}
        />
      </label>

      {cv.secciones.map((seccion, s) =>
        seccion.items.length === 0 ? null : (
          <fieldset key={seccion.clave} className="space-y-3">
            <legend className="mb-2 text-sm font-semibold uppercase tracking-wide text-noche-200">
              {seccion.titulo}
            </legend>
            {seccion.items.map((item, i) => (
              <div key={`${item.titulo}-${i}`} className="cristal space-y-2 p-3.5">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-white">
                      {item.titulo}
                      {item.organizacion && (
                        <span className="text-noche-300"> — {item.organizacion}</span>
                      )}
                    </p>
                    {item.periodo && <p className="text-xs text-noche-500">{item.periodo}</p>}
                  </div>
                  <div className="flex shrink-0 gap-1 text-noche-400">
                    <BotonIcono titulo="Subir" onClick={() => moverItem(s, i, -1)}>
                      ↑
                    </BotonIcono>
                    <BotonIcono titulo="Bajar" onClick={() => moverItem(s, i, 1)}>
                      ↓
                    </BotonIcono>
                    <BotonIcono titulo="Quitar del CV" onClick={() => quitarItem(s, i)}>
                      ✕
                    </BotonIcono>
                  </div>
                </div>

                {item.descripcion !== undefined && (
                  <textarea
                    className="campo min-h-20 resize-y text-sm"
                    value={item.descripcion}
                    onChange={(e) => cambiarItem(s, i, { descripcion: e.target.value })}
                  />
                )}

                {item.vinietas.map((vinieta, v) => (
                  <div key={v} className="flex items-start gap-2">
                    <span className="pt-2.5 text-noche-500">•</span>
                    <textarea
                      className="campo min-h-16 flex-1 resize-y text-sm"
                      value={vinieta}
                      onChange={(e) =>
                        cambiarItem(s, i, {
                          vinietas: item.vinietas.map((x, vi) => (vi === v ? e.target.value : x)),
                        })
                      }
                    />
                    <BotonIcono
                      titulo="Quitar viñeta"
                      onClick={() =>
                        cambiarItem(s, i, { vinietas: item.vinietas.filter((_, vi) => vi !== v) })
                      }
                    >
                      ✕
                    </BotonIcono>
                  </div>
                ))}
                <button
                  onClick={() => cambiarItem(s, i, { vinietas: [...item.vinietas, ''] })}
                  className="text-xs text-brand-300 transition hover:text-brand-200"
                >
                  + Añadir viñeta
                </button>
              </div>
            ))}
          </fieldset>
        ),
      )}

      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-semibold uppercase tracking-wide text-noche-200">
          Conocimientos
        </legend>
        {cv.habilidades.map((h, indice) => (
          <label key={h.categoria} className="block">
            <span className="mb-1 block text-xs text-noche-400">{h.categoria}</span>
            <input
              className="campo text-sm"
              value={h.items}
              onChange={(e) =>
                onCambio({
                  ...cv,
                  habilidades: cv.habilidades.map((x, i) =>
                    i === indice ? { ...x, items: e.target.value } : x,
                  ),
                })
              }
            />
          </label>
        ))}
      </fieldset>

      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold uppercase tracking-wide text-noche-200">
          Idiomas
        </span>
        <input
          className="campo text-sm"
          value={cv.idiomas}
          onChange={(e) => onCambio({ ...cv, idiomas: e.target.value })}
        />
      </label>
    </div>
  )
}

function BotonIcono({
  titulo,
  onClick,
  children,
}: {
  titulo: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={titulo}
      aria-label={titulo}
      className="rounded-lg px-2 py-1 text-sm transition hover:bg-white/5 hover:text-white"
    >
      {children}
    </button>
  )
}
