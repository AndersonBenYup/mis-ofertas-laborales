import type { EstadoPostulacion } from '@/types'

const ESTILOS: Record<EstadoPostulacion, { clase: string; texto: string }> = {
  nueva: { clase: 'bg-brand-400/10 text-brand-300 ring-brand-400/25', texto: 'Nueva' },
  postulada: { clase: 'bg-amber-400/10 text-amber-300 ring-amber-400/25', texto: 'Postulada' },
  entrevista: {
    clase: 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/25',
    texto: 'Entrevista',
  },
  rechazada: { clase: 'bg-rose-400/10 text-rose-300 ring-rose-400/25', texto: 'Rechazada' },
  descartada: { clase: 'bg-white/5 text-noche-300 ring-white/10', texto: 'Descartada' },
}

export function EtiquetaEstado({ estado }: { estado: EstadoPostulacion }) {
  const { clase, texto } = ESTILOS[estado]
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${clase}`}
    >
      {texto}
    </span>
  )
}
