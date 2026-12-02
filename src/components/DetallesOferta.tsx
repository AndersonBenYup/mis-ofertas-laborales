import type { Oferta } from '@/types'

/**
 * Empresa, ciudad y datos del empleo, para reconocer una oferta de un vistazo.
 * Solo muestra lo que el correo de alerta traía: las ofertas antiguas pueden
 * tener solo empresa y ciudad.
 */
export function DetallesOferta({ oferta, compacto = false }: { oferta: Oferta; compacto?: boolean }) {
  const datos = [
    oferta.ubicacion && { icono: '📍', texto: oferta.ubicacion },
    oferta.modalidad && { icono: '🏠', texto: oferta.modalidad },
    oferta.jornada && { icono: '🕒', texto: oferta.jornada },
    oferta.salario && { icono: '💰', texto: oferta.salario },
  ].filter((d): d is { icono: string; texto: string } => Boolean(d))

  return (
    <div className={compacto ? 'space-y-1' : 'space-y-2'}>
      <p className="text-sm text-noche-200">
        <span aria-hidden>🏢 </span>
        <span className="font-medium">{oferta.empresa}</span>
      </p>
      {datos.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {datos.map(({ icono, texto }) => (
            <li
              key={icono}
              className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-xs text-noche-300"
            >
              <span aria-hidden>{icono} </span>
              {texto}
            </li>
          ))}
        </ul>
      )}
      {oferta.resumen && !compacto && (
        <p className="line-clamp-2 text-xs leading-relaxed text-noche-400">{oferta.resumen}</p>
      )}
    </div>
  )
}
