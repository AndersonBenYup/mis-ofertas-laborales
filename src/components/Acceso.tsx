import { useState } from 'react'
import * as api from '@/lib/api'

interface Props {
  /** Mensaje del último intento fallido, si lo hubo. */
  error: string | null
  onEntrar: (clave: string) => void
}

/**
 * Pantalla de acceso. La clave queda en `localStorage` y viaja en una cabecera
 * con cada llamada; el backend la valida en todas las funciones.
 */
export function Acceso({ error, onEntrar }: Props) {
  const [clave, setClave] = useState('')

  const enviar = (evento: React.FormEvent) => {
    evento.preventDefault()
    const limpia = clave.trim()
    if (!limpia) return
    api.guardarClave(limpia)
    onEntrar(limpia)
  }

  return (
    <main className="flex min-h-svh items-center justify-center px-5 py-10">
      <form onSubmit={enviar} className="animate-aparecer w-full max-w-sm">
        <div className="mb-8 text-center">
          {/* El halo detrás del icono es lo único llamativo de la pantalla:
              guía la mirada al centro antes de leer nada. */}
          <span className="relative mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-fuchsia-600 text-2xl shadow-halo">
            <span className="animate-respirar absolute inset-0 -z-10 rounded-2xl bg-brand-500/40 blur-2xl" />
            <span aria-hidden>✦</span>
          </span>
          <h1 className="mt-5 bg-gradient-to-r from-white via-brand-100 to-fuchsia-200 bg-clip-text text-2xl font-semibold tracking-tight text-transparent">
            Mis Ofertas Laborales
          </h1>
          <p className="mt-2 text-sm text-noche-400">
            Introduce tu clave de acceso para continuar.
          </p>
        </div>

        <div className="cristal space-y-4 p-6">
          <input
            type="password"
            value={clave}
            onChange={(e) => setClave(e.target.value)}
            autoFocus
            autoComplete="current-password"
            placeholder="Clave de acceso"
            className="campo text-center tracking-widest"
          />

          {error && (
            <p className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={clave.trim() === ''}
            className="boton-principal w-full py-3"
          >
            Entrar
          </button>
        </div>

        <p className="mt-6 text-center text-xs text-noche-600">
          Este panel lee y envía correo en tu nombre. No compartas la clave.
        </p>
      </form>
    </main>
  )
}
