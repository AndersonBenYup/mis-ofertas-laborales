/**
 * Embudo de las postulaciones: en qué punto está cada oferta.
 *
 * Una barra apilada en vez de cinco cifras sueltas, porque lo que importa no es
 * el número absoluto sino la proporción — ver de un vistazo que hay 40 ofertas
 * nuevas y solo 2 postuladas dice más que las dos cifras por separado.
 */

import type { EstadoPostulacion, Oferta } from '@/types'

const TRAMOS: { estado: EstadoPostulacion; texto: string; barra: string; punto: string }[] = [
  {
    estado: 'nueva',
    texto: 'Nuevas',
    barra: 'bg-gradient-to-r from-brand-500 to-brand-400',
    punto: 'bg-brand-400',
  },
  {
    estado: 'postulada',
    texto: 'Postuladas',
    barra: 'bg-gradient-to-r from-amber-500 to-amber-400',
    punto: 'bg-amber-400',
  },
  {
    estado: 'entrevista',
    texto: 'Entrevista',
    barra: 'bg-gradient-to-r from-emerald-500 to-emerald-400',
    punto: 'bg-emerald-400',
  },
  {
    estado: 'rechazada',
    texto: 'Rechazadas',
    barra: 'bg-gradient-to-r from-rose-500 to-rose-400',
    punto: 'bg-rose-400',
  },
  {
    estado: 'descartada',
    texto: 'Descartadas',
    barra: 'bg-noche-600',
    punto: 'bg-noche-500',
  },
]

interface Props {
  ofertas: Oferta[]
  onSeleccionar: (estado: EstadoPostulacion) => void
}

export function Embudo({ ofertas, onSeleccionar }: Props) {
  const total = ofertas.length
  const conteo = TRAMOS.map((tramo) => ({
    ...tramo,
    cantidad: ofertas.filter((oferta) => oferta.estado === tramo.estado).length,
  }))

  if (total === 0) return null

  return (
    <section className="cristal p-5">
      <h2 className="text-sm font-semibold tracking-tight text-white">
        Estado de tus postulaciones
      </h2>

      <div className="mt-4 flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-white/5">
        {conteo
          .filter((tramo) => tramo.cantidad > 0)
          .map((tramo) => (
            <div
              key={tramo.estado}
              className={`${tramo.barra} transition-all duration-700 ease-out`}
              style={{ width: `${(tramo.cantidad / total) * 100}%` }}
              title={`${tramo.texto}: ${tramo.cantidad}`}
            />
          ))}
      </div>

      <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-5">
        {conteo.map((tramo) => (
          <li key={tramo.estado}>
            <button
              type="button"
              onClick={() => onSeleccionar(tramo.estado)}
              className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left transition hover:bg-white/5"
            >
              <span className={`h-2 w-2 shrink-0 rounded-full ${tramo.punto}`} />
              <span className="truncate text-xs text-noche-300">{tramo.texto}</span>
              <span className="ml-auto text-xs font-semibold tabular-nums text-white">
                {tramo.cantidad}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
