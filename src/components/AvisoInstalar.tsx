import { useEffect, useState } from 'react'
import * as pwa from '@/lib/pwa'

const OCULTO = 'mis-ofertas:instalar-oculto'

/**
 * Invitación a instalar la app en el móvil.
 *
 * Solo aparece cuando el navegador confirma que se puede instalar (no está ya
 * instalada, se sirve por HTTPS, hay manifiesto y service worker). Si se
 * descarta, no vuelve a salir: se recuerda en `localStorage`.
 */
export function AvisoInstalar() {
  const [disponible, setDisponible] = useState(pwa.sePuedeInstalar)
  const [oculto, setOculto] = useState(() => localStorage.getItem(OCULTO) === 'si')

  useEffect(() => pwa.suscribirseAInstalacion(setDisponible), [])

  if (!disponible || oculto) return null

  const descartar = () => {
    localStorage.setItem(OCULTO, 'si')
    setOculto(true)
  }

  return (
    <div className="animate-aparecer flex items-center gap-3 rounded-2xl border border-brand-400/25 bg-gradient-to-r from-brand-500/15 via-fuchsia-500/10 to-transparent p-3 sm:p-4">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-fuchsia-600 text-lg shadow-halo">
        ✦
      </span>
      <div className="min-w-0">
        <p className="text-sm font-medium text-white">Instálala en tu celular</p>
        <p className="text-xs text-noche-400">
          Se abre como una app, a pantalla completa y sin barra del navegador.
        </p>
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-1">
        <button
          onClick={() => void pwa.instalar()}
          className="boton-principal px-3 py-2"
        >
          Instalar
        </button>
        <button
          onClick={descartar}
          aria-label="No mostrar más"
          className="rounded-lg p-2 text-noche-500 transition hover:bg-white/5 hover:text-white"
        >
          ✕
        </button>
      </div>
    </div>
  )
}
