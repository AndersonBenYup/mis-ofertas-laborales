import { useMemo, useState } from 'react'
import { CompositorCorreo, type DatosEnvio } from '@/components/CompositorCorreo'
import { EtiquetaEstado } from '@/components/EtiquetaEstado'
import * as api from '@/lib/api'
import type { CVAlmacenado, EstadoPostulacion, Oferta } from '@/types'

const FILTROS: { valor: EstadoPostulacion | 'todas'; texto: string }[] = [
  { valor: 'todas', texto: 'Todas' },
  { valor: 'nueva', texto: 'Nuevas' },
  { valor: 'postulada', texto: 'Postuladas' },
  { valor: 'entrevista', texto: 'Entrevista' },
  { valor: 'rechazada', texto: 'Rechazadas' },
  { valor: 'descartada', texto: 'Descartadas' },
]

const ESTADOS: EstadoPostulacion[] = [
  'nueva',
  'postulada',
  'entrevista',
  'rechazada',
  'descartada',
]

const formatearFecha = (iso: string): string =>
  new Date(iso).toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })

interface Props {
  ofertas: Oferta[]
  cvs: CVAlmacenado[]
  onCambio: () => void
}

export function Ofertas({ ofertas, cvs, onCambio }: Props) {
  const [filtro, setFiltro] = useState<EstadoPostulacion | 'todas'>('todas')
  const [busqueda, setBusqueda] = useState('')
  const [postulando, setPostulando] = useState<Oferta | null>(null)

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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1">
          {FILTROS.map(({ valor, texto }) => (
            <button
              key={valor}
              onClick={() => setFiltro(valor)}
              className={`rounded-full px-3 py-1 text-sm font-medium ${
                filtro === valor
                  ? 'bg-brand-600 text-white'
                  : 'bg-white text-gray-600 ring-1 ring-inset ring-gray-300 hover:bg-gray-50'
              }`}
            >
              {texto}
            </button>
          ))}
        </div>
        <input
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar empresa o puesto…"
          className="ml-auto w-56 rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
        />
      </div>

      {visibles.length === 0 ? (
        <p className="rounded-lg border border-dashed border-gray-300 bg-white px-6 py-10 text-center text-sm text-gray-500">
          {ofertas.length === 0
            ? 'Todavía no hay ofertas. Pulsa «Sincronizar» para traerlas de Gmail.'
            : 'Ninguna oferta coincide con el filtro.'}
        </p>
      ) : (
        <ul className="space-y-2">
          {visibles.map((oferta) => (
            <li
              key={oferta.id}
              className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-medium text-gray-900">{oferta.puesto}</h3>
                    <EtiquetaEstado estado={oferta.estado} />
                  </div>
                  <p className="mt-0.5 text-sm text-gray-700">{oferta.empresa}</p>
                  <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-gray-500">
                    <span>{oferta.fuente}</span>
                    {oferta.ubicacion && <span>{oferta.ubicacion}</span>}
                    <span>{formatearFecha(oferta.fechaDeteccion)}</span>
                    {oferta.perfilEnviado && (
                      <span className="font-medium text-gray-600">
                        CV enviado: {oferta.perfilEnviado}
                      </span>
                    )}
                    {oferta.url && (
                      <a
                        href={oferta.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-brand-600 hover:underline"
                      >
                        Ver oferta ↗
                      </a>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={oferta.estado}
                    onChange={(e) =>
                      void cambiarEstado(oferta.id, e.target.value as EstadoPostulacion)
                    }
                    className="rounded-md border border-gray-300 px-2 py-1.5 text-xs focus:border-brand-500 focus:outline-none"
                  >
                    {ESTADOS.map((estado) => (
                      <option key={estado} value={estado}>
                        {estado}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => setPostulando(oferta)}
                    className="rounded-md bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700"
                  >
                    Postular
                  </button>
                </div>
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
