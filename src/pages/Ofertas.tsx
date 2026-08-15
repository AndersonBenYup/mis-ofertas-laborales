import { useMemo, useState } from 'react'
import { CompositorCorreo, type DatosEnvio } from '@/components/CompositorCorreo'
import { EtiquetaEstado } from '@/components/EtiquetaEstado'
import { Filtros } from '@/components/Filtros'
import * as api from '@/lib/api'
import { diaMes } from '@/lib/fechas'
import type { CVAlmacenado, EstadoPostulacion, Oferta } from '@/types'

type Filtro = EstadoPostulacion | 'todas'

const TEXTOS: { valor: Filtro; texto: string }[] = [
  { valor: 'nueva', texto: 'Nuevas' },
  { valor: 'postulada', texto: 'Postuladas' },
  { valor: 'entrevista', texto: 'Entrevista' },
  { valor: 'todas', texto: 'Todas' },
  { valor: 'rechazada', texto: 'Rechazadas' },
  { valor: 'descartada', texto: 'Descartadas' },
]

const ESTADOS: { valor: EstadoPostulacion; texto: string }[] = [
  { valor: 'nueva', texto: 'Nueva' },
  { valor: 'postulada', texto: 'Postulada' },
  { valor: 'entrevista', texto: 'Entrevista' },
  { valor: 'rechazada', texto: 'Rechazada' },
  { valor: 'descartada', texto: 'Descartada' },
]

interface Props {
  ofertas: Oferta[]
  cvs: CVAlmacenado[]
  onCambio: () => void
  filtroInicial?: Filtro
}

export function Ofertas({ ofertas, cvs, onCambio, filtroInicial = 'nueva' }: Props) {
  const [filtro, setFiltro] = useState<Filtro>(filtroInicial)
  const [busqueda, setBusqueda] = useState('')
  const [postulando, setPostulando] = useState<Oferta | null>(null)

  const opciones = useMemo(
    () =>
      TEXTOS.map(({ valor, texto }) => ({
        valor,
        texto,
        contador:
          valor === 'todas'
            ? ofertas.length
            : ofertas.filter((oferta) => oferta.estado === valor).length,
      })),
    [ofertas],
  )

  const visibles = useMemo(() => {
    const termino = busqueda.trim().toLowerCase()
    return ofertas.filter((oferta) => {
      if (filtro !== 'todas' && oferta.estado !== filtro) return false
      if (!termino) return true
      return (
        oferta.empresa.toLowerCase().includes(termino) ||
        oferta.puesto.toLowerCase().includes(termino)
      )
    })
  }, [ofertas, filtro, busqueda])

  const cambiarEstado = async (id: string, estado: EstadoPostulacion) => {
    await api.patchOferta(id, { estado })
    onCambio()
  }

  const enviarPostulacion = async (oferta: Oferta, datos: DatosEnvio) => {
    if (!datos.perfil) throw new Error('Elige qué CV adjuntar')
    await api.postular({
      ofertaId: oferta.id,
      perfil: datos.perfil,
      correoDestino: datos.correoDestino,
      asunto: datos.asunto,
      cuerpo: datos.cuerpo,
    })
    setPostulando(null)
    onCambio()
  }

  return (
    <div className="space-y-5">
      <Filtros opciones={opciones} activo={filtro} onCambiar={setFiltro} />

      <div className="relative sm:max-w-xs">
        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-noche-500">
          ⌕
        </span>
        <input
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar empresa o puesto…"
          className="campo pl-9"
        />
      </div>

      {visibles.length === 0 ? (
        <p className="cristal border-dashed px-6 py-12 text-center text-sm text-noche-400">
          {ofertas.length === 0
            ? 'Todavía no hay ofertas. Pulsa «Sincronizar» para traerlas de Gmail.'
            : 'Ninguna oferta coincide con este filtro.'}
        </p>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {visibles.map((oferta) => (
            <li
              key={oferta.id}
              className="cristal animate-aparecer flex flex-col p-4 transition duration-300 hover:border-white/20 hover:bg-white/[0.06] sm:p-5"
            >
              <div className="flex flex-wrap items-center gap-2">
                <EtiquetaEstado estado={oferta.estado} />
                <span className="rounded-full bg-white/5 px-2 py-0.5 text-xs text-noche-400">
                  {oferta.fuente}
                </span>
                <span className="ml-auto text-xs tabular-nums text-noche-500">
                  {diaMes(oferta.fechaDeteccion)}
                </span>
              </div>

              <h3 className="mt-3 font-medium leading-snug tracking-tight text-white">
                {oferta.puesto}
              </h3>
              <p className="mt-1 text-sm text-noche-300">{oferta.empresa}</p>

              <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-noche-500">
                {oferta.ubicacion && <span>{oferta.ubicacion}</span>}
                {oferta.perfilEnviado && (
                  <span className="text-emerald-300/80">CV enviado: {oferta.perfilEnviado}</span>
                )}
                {oferta.url && (
                  <a
                    href={oferta.url}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-brand-300 transition hover:text-brand-200"
                  >
                    Ver oferta ↗
                  </a>
                )}
              </p>

              <div className="mt-4 flex items-center gap-2 pt-1">
                <button
                  onClick={() => setPostulando(oferta)}
                  className="boton-principal px-3.5 py-2"
                >
                  <span aria-hidden>✦</span>
                  Postular
                </button>
                <select
                  value={oferta.estado}
                  onChange={(e) =>
                    void cambiarEstado(oferta.id, e.target.value as EstadoPostulacion)
                  }
                  aria-label="Cambiar estado"
                  className="ml-auto rounded-xl border border-white/10 bg-noche-900/80 px-2.5 py-2 text-sm text-noche-200 transition hover:border-white/20 focus:border-brand-400/60 focus:outline-none"
                >
                  {ESTADOS.map(({ valor, texto }) => (
                    <option key={valor} value={valor} className="bg-noche-900">
                      {texto}
                    </option>
                  ))}
                </select>
              </div>
            </li>
          ))}
        </ul>
      )}

      {postulando && (
        <CompositorCorreo
          titulo="Postular a la oferta"
          subtitulo={`${postulando.puesto} — ${postulando.empresa}`}
          correoDestino={postulando.correoContacto ?? ''}
          correoEditable
          cvs={cvs}
          cvObligatorio
          autoGenerar
          onGenerar={(instrucciones) =>
            api.generarBorradorPostulacion(postulando.id, instrucciones)
          }
          onEnviar={(datos) => enviarPostulacion(postulando, datos)}
          onCerrar={() => setPostulando(null)}
        />
      )}
    </div>
  )
}

export type { Filtro as FiltroOfertas }
