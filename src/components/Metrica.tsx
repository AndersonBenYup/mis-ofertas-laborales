/**
 * Contador grande del resumen.
 *
 * Es un botón, no un adorno: pulsarlo lleva a la lista ya filtrada por eso
 * mismo que estás mirando. Una cifra sin salida obliga a buscarla a mano.
 */

export type TonoMetrica = 'violeta' | 'ambar' | 'verde' | 'rosa' | 'neutro'

const TONOS: Record<TonoMetrica, { valor: string; punto: string; halo: string }> = {
  violeta: {
    valor: 'text-brand-200',
    punto: 'bg-brand-400',
    halo: 'group-hover:shadow-[0_0_28px_-6px_rgb(167_139_250/0.55)]',
  },
  ambar: {
    valor: 'text-amber-200',
    punto: 'bg-amber-400',
    halo: 'group-hover:shadow-[0_0_28px_-6px_rgb(251_191_36/0.5)]',
  },
  verde: {
    valor: 'text-emerald-200',
    punto: 'bg-emerald-400',
    halo: 'group-hover:shadow-[0_0_28px_-6px_rgb(52_211_153/0.5)]',
  },
  rosa: {
    valor: 'text-fuchsia-200',
    punto: 'bg-fuchsia-400',
    halo: 'group-hover:shadow-[0_0_28px_-6px_rgb(232_121_249/0.5)]',
  },
  neutro: {
    valor: 'text-noche-200',
    punto: 'bg-noche-400',
    halo: '',
  },
}

interface Props {
  etiqueta: string
  valor: number
  tono: TonoMetrica
  /** Texto pequeño bajo la cifra: contexto, no decoración. */
  detalle?: string
  onClick?: () => void
}

export function Metrica({ etiqueta, valor, tono, detalle, onClick }: Props) {
  const { valor: colorValor, punto, halo } = TONOS[tono]

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={`cristal group p-4 text-left transition duration-300 hover:border-white/20 hover:bg-white/[0.07] disabled:cursor-default ${halo}`}
    >
      <span className="flex items-center gap-2">
        <span className={`h-1.5 w-1.5 rounded-full ${punto}`} />
        <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-noche-400">
          {etiqueta}
        </span>
      </span>
      <span
        className={`mt-2 block text-4xl font-semibold leading-none tracking-tight tabular-nums ${colorValor}`}
      >
        {valor}
      </span>
      {detalle && <span className="mt-1.5 block text-xs text-noche-500">{detalle}</span>}
    </button>
  )
}
