import type { EstadoPostulacion } from '@/types'

const ESTILOS: Record<EstadoPostulacion, { clase: string; texto: string }> = {
  nueva: { clase: 'bg-blue-50 text-blue-700 ring-blue-200', texto: 'Nueva' },
  postulada: { clase: 'bg-amber-50 text-amber-800 ring-amber-200', texto: 'Postulada' },
  entrevista: { clase: 'bg-emerald-50 text-emerald-800 ring-emerald-200', texto: 'Entrevista' },
  rechazada: { clase: 'bg-red-50 text-red-700 ring-red-200', texto: 'Rechazada' },
  descartada: { clase: 'bg-gray-100 text-gray-600 ring-gray-200', texto: 'Descartada' },
}

export function EtiquetaEstado({ estado }: { estado: EstadoPostulacion }) {
  const { clase, texto } = ESTILOS[estado]
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${clase}`}
    >
      {texto}
    </span>
  )
}
