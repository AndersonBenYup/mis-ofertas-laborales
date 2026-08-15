export interface OpcionFiltro<T extends string> {
  valor: T
  texto: string
  contador: number
}

interface Props<T extends string> {
  opciones: OpcionFiltro<T>[]
  activo: T
  onCambiar: (valor: T) => void
}

/**
 * Fila de filtros con contador.
 *
 * Se desborda en horizontal en el móvil en vez de partirse en varias líneas:
 * así la lista de correos empieza siempre a la misma altura y el pulgar puede
 * deslizar los filtros como un carrusel.
 */
export function Filtros<T extends string>({ opciones, activo, onCambiar }: Props<T>) {
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden">
      {opciones.map(({ valor, texto, contador }) => {
        const seleccionado = activo === valor
        return (
          <button
            key={valor}
            onClick={() => onCambiar(valor)}
            className={`flex shrink-0 items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
              seleccionado
                ? 'bg-gradient-to-r from-brand-600 to-fuchsia-600 text-white shadow-lg shadow-brand-900/40'
                : 'border border-white/10 bg-white/[0.04] text-noche-300 hover:border-white/20 hover:bg-white/[0.08] hover:text-white'
            }`}
          >
            {texto}
            <span
              className={`rounded-full px-1.5 text-xs tabular-nums ${
                seleccionado ? 'bg-white/20 text-white' : 'bg-white/5 text-noche-400'
              }`}
            >
              {contador}
            </span>
          </button>
        )
      })}
    </div>
  )
}
