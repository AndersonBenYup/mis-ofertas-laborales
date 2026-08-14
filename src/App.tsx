import { useCallback, useEffect, useState } from 'react'
import { Acceso } from '@/components/Acceso'
import * as api from '@/lib/api'
import { Actualizaciones } from '@/pages/Actualizaciones'
import { Ofertas } from '@/pages/Ofertas'
import type { Actualizacion, CVAlmacenado, Oferta } from '@/types'

type Pestana = 'ofertas' | 'actualizaciones'

function App() {
  const [clave, setClave] = useState<string | null>(() => api.leerClave())
  const [errorAcceso, setErrorAcceso] = useState<string | null>(null)
  const [ofertas, setOfertas] = useState<Oferta[]>([])
  const [actualizaciones, setActualizaciones] = useState<Actualizacion[]>([])
  const [cvs, setCvs] = useState<CVAlmacenado[]>([])
  const [pestana, setPestana] = useState<Pestana>('ofertas')
  const [cargando, setCargando] = useState(true)
  const [sincronizando, setSincronizando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  const obtenerDatos = useCallback(async () => {
    const [ofertas, actualizaciones, cvs] = await Promise.all([
      api.getOfertas(),
      api.getActualizaciones(),
      api.getCVs(),
    ])
    return { ofertas, actualizaciones, cvs }
  }, [])

  const aplicar = useCallback((datos: Awaited<ReturnType<typeof obtenerDatos>>) => {
    setOfertas(datos.ofertas)
    setActualizaciones(datos.actualizaciones)
    setCvs(datos.cvs)
  }, [])

  /**
   * Un 401 no es un error más: la clave dejó de valer, así que se vuelve a la
   * pantalla de acceso en vez de mostrar un aviso rojo sobre datos vacíos.
   */
  const manejarFallo = useCallback((e: unknown, porDefecto: string) => {
    if (e instanceof api.ErrorNoAutorizado) {
      setClave(null)
      setErrorAcceso(e.message)
      return
    }
    setError(e instanceof Error ? e.message : porDefecto)
  }, [])

  /** Recarga usada por los manejadores de eventos (botones, envíos). */
  const cargar = useCallback(async () => {
    try {
      aplicar(await obtenerDatos())
      setError(null)
    } catch (e) {
      manejarFallo(e, 'No se pudieron cargar los datos')
    }
  }, [obtenerDatos, aplicar, manejarFallo])

  // La carga inicial no toca el estado de forma síncrona dentro del efecto:
  // todo ocurre en los callbacks de la promesa, y se descarta si el componente
  // se desmonta antes de que llegue la respuesta.
  useEffect(() => {
    if (!clave) return

    let activo = true
    obtenerDatos()
      .then((datos) => {
        if (activo) aplicar(datos)
      })
      .catch((e: unknown) => {
        if (activo) manejarFallo(e, 'No se pudieron cargar los datos')
      })
      .finally(() => {
        if (activo) setCargando(false)
      })
    return () => {
      activo = false
    }
  }, [clave, obtenerDatos, aplicar, manejarFallo])

  const sincronizar = async () => {
    setSincronizando(true)
    setError(null)
    setAviso(null)
    try {
      const resultado = await api.sincronizar()
      setAviso(
        `${resultado.revisados} correos revisados · ${resultado.ofertasNuevas} ofertas nuevas · ${resultado.actualizacionesNuevas} actualizaciones nuevas`,
      )
      await cargar()
    } catch (e) {
      manejarFallo(e, 'Falló la sincronización')
    } finally {
      setSincronizando(false)
    }
  }

  const salir = () => {
    api.olvidarClave()
    setErrorAcceso(null)
    setClave(null)
  }

  if (!clave) {
    return (
      <Acceso
        error={errorAcceso}
        onEntrar={(nueva) => {
          setErrorAcceso(null)
          setError(null)
          setCargando(true)
          setClave(nueva)
        }}
      />
    )
  }

  const sinPostular = ofertas.filter((oferta) => oferta.estado === 'nueva').length
  const sinResponder = actualizaciones.filter(
    (actualizacion) => actualizacion.tienePreguntas && !actualizacion.respondida,
  ).length

  return (
    <main className="min-h-svh bg-gray-50">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-6 py-4">
          <h1 className="text-lg font-semibold text-gray-900">Mis Ofertas Laborales</h1>
          <div className="flex items-center gap-3">
            <button
              onClick={() => void sincronizar()}
              disabled={sincronizando}
              className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {sincronizando ? 'Sincronizando…' : 'Sincronizar Gmail'}
            </button>
            <button
              onClick={salir}
              className="rounded-md px-3 py-2 text-sm font-medium text-gray-500 hover:text-gray-800"
            >
              Salir
            </button>
          </div>
        </div>

        <nav className="mx-auto flex max-w-5xl gap-6 px-6">
          {(
            [
              ['ofertas', 'Ofertas', sinPostular],
              ['actualizaciones', 'Respuestas de empresas', sinResponder],
            ] as const
          ).map(([clave, texto, contador]) => (
            <button
              key={clave}
              onClick={() => setPestana(clave)}
              className={`-mb-px flex items-center gap-2 border-b-2 px-1 py-3 text-sm font-medium ${
                pestana === clave
                  ? 'border-brand-600 text-brand-700'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              {texto}
              {contador > 0 && (
                <span className="rounded-full bg-brand-100 px-2 py-0.5 text-xs font-semibold text-brand-700">
                  {contador}
                </span>
              )}
            </button>
          ))}
        </nav>
      </header>

      <section className="mx-auto max-w-5xl space-y-4 px-6 py-8">
        {aviso && (
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {aviso}
          </p>
        )}
        {error && (
          <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </p>
        )}

        {cargando ? (
          <p className="px-1 py-10 text-center text-sm text-gray-500">Cargando…</p>
        ) : pestana === 'ofertas' ? (
          <Ofertas ofertas={ofertas} cvs={cvs} onCambio={() => void cargar()} />
        ) : (
          <Actualizaciones
            actualizaciones={actualizaciones}
            cvs={cvs}
            onCambio={() => void cargar()}
          />
        )}
      </section>
    </main>
  )
}

export default App
