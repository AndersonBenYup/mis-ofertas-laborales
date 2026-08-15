import { RASGOS, type TipoActualizacion } from '@/lib/clasificacion'

/** Píldora que dice de un vistazo qué es un correo de la bandeja. */
export function EtiquetaTipo({ tipo }: { tipo: TipoActualizacion }) {
  const { etiqueta, clase } = RASGOS[tipo]
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${clase}`}
    >
      {etiqueta}
    </span>
  )
}
