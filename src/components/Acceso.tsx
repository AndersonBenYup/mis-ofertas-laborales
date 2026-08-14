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
    <main className="flex min-h-svh items-center justify-center bg-gray-50 px-6">
      <form
        onSubmit={enviar}
        className="w-full max-w-sm space-y-4 rounded-xl border border-gray-200 bg-white p-6 shadow-sm"
      >
        <div>
          <h1 className="text-lg font-semibold text-gray-900">Mis Ofertas Laborales</h1>
          <p className="mt-1 text-sm text-gray-500">Introduce la clave de acceso para continuar.</p>
        </div>

        <input
          type="password"
          value={clave}
          onChange={(e) => setClave(e.target.value)}
          autoFocus
          autoComplete="current-password"
          placeholder="Clave de acceso"
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
        />

        {error && (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={clave.trim() === ''}
          className="w-full rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
        >
          Entrar
        </button>
      </form>
    </main>
  )
}
