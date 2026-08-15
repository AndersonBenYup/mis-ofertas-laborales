import { useCallback, useEffect, useMemo, useState } from 'react'
import { Acceso } from '@/components/Acceso'
import { AvisoInstalar } from '@/components/AvisoInstalar'
import * as api from '@/lib/api'
import { clasificarTodas, esperaRespuesta } from '@/lib/clasificacion'
import { Actualizaciones, type FiltroBandeja } from '@/pages/Actualizaciones'
import { Ofertas, type FiltroOfertas } from '@/pages/Ofertas'
import { Resumen } from '@/pages/Resumen'
import type { Actualizacion, CVAlmacenado, Oferta, ResultadoSync } from '@/types'

type Pestana = 'resumen' | 'ofertas' | 'respuestas'

/**
 * Destino de navegación.
 *
 * Lleva un contador porque los filtros de cada página son estado interno suyo:
 * el contador entra en la `key` de React y fuerza el remontaje, de modo que
 * pulsar «ofertas nuevas» en el resumen abre siempre ese filtro, aunque ya
 * hubieras estado en la pestaña y lo hubieras cambiado a mano.
 */
interface Destino {
  pestana: Pestana
  filtroOfertas: FiltroOfertas
  filtroBandeja: FiltroBandeja
  visita: number
}

/**
 * Pestaña de arranque.
 *
 * Los accesos directos del manifiesto (los que salen al mantener pulsado el
 * icono en el móvil) abren `/?ir=respuestas` o `/?ir=ofertas`. Sin esto
 * llevarían igualmente al inicio y no servirían de nada.
 */
function pestanaInicial(): Pestana {
  const destino = new URLSearchParams(window.location.search).get('ir')
  return destino === 'respuestas' || destino === 'ofertas' ? destino : 'resumen'
}

const DESTINO_INICIAL: Destino = {
  pestana: pestanaInicial(),
  filtroOfertas: 'nueva',
  filtroBandeja: 'pendientes',
  visita: 0,
}

const PESTANAS: { valor: Pestana; texto: string; icono: string }[] = [
  { valor: 'resumen', texto: 'Inicio', icono: '◈' },
  { valor: 'ofertas', texto: 'Ofertas', icono: '❒' },
  { valor: 'respuestas', texto: 'Correos', icono: '✉' },
]

function App() {
  const [clave, setClave] = useState<string | null>(() => api.leerClave())
  const [errorAcceso, setErrorAcceso] = useState<string | null>(null)
  const [ofertas, setOfertas] = useState<Oferta[]>([])
  const [actualizaciones, setActualizaciones] = useState<Actualizacion[]>([])
  const [cvs, setCvs] = useState<CVAlmacenado[]>([])
  const [ultimaSync, setUltimaSync] = useState<ResultadoSync | null>(null)
  const [destino, setDestino] = useState<Destino>(DESTINO_INICIAL)
  const [cargando, setCargando] = useState(true)
  const [sincronizando, setSincronizando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  const obtenerDatos = useCallback(async () => {
    const [ofertas, actualizaciones, cvs, salud] = await Promise.all([
      api.getOfertas(),
      api.getActualizaciones(),
      api.getCVs(),
      api.getSalud(),
    ])
    return { ofertas, actualizaciones, cvs, ultimaSync: salud.ultimaSync }
  }, [])

  const aplicar = useCallback((datos: Awaited<ReturnType<typeof obtenerDatos>>) => {
    setOfertas(datos.ofertas)
    setActualizaciones(datos.actualizaciones)
    setCvs(datos.cvs)
    setUltimaSync(datos.ultimaSync)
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

  const clasificadas = useMemo(() => clasificarTodas(actualizaciones), [actualizaciones])
  const pendientes = useMemo(
    () => clasificadas.filter(esperaRespuesta).length,
    [clasificadas],
  )
  const sinRevisar = useMemo(
    () => ofertas.filter((oferta) => oferta.estado === 'nueva').length,
    [ofertas],
  )

  const contadorDe = (pestana: Pestana): number =>
    pestana === 'ofertas' ? sinRevisar : pestana === 'respuestas' ? pendientes : 0

  const ir = (cambios: Partial<Omit<Destino, 'visita'>>) =>
    setDestino((actual) => ({ ...actual, ...cambios, visita: actual.visita + 1 }))

  const sincronizar = async () => {
    setSincronizando(true)
    setError(null)
    setAviso(null)
    try {
      const resultado = await api.sincronizar()
      setAviso(
        `${resultado.revisados} correos revisados · ${resultado.ofertasNuevas} ofertas nuevas · ${resultado.actualizacionesNuevas} respuestas nuevas`,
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

  const contenido = cargando ? (
    <div className="space-y-3 py-6">
      {[0, 1, 2].map((i) => (
        <div key={i} className="cristal animate-respirar h-28" style={{ animationDelay: `${i * 150}ms` }} />
      ))}
    </div>
  ) : destino.pestana === 'resumen' ? (
    <Resumen
      ofertas={ofertas}
      actualizaciones={clasificadas}
      cvs={cvs}
      ultimaSync={ultimaSync}
      onIrOfertas={(estado) => ir({ pestana: 'ofertas', filtroOfertas: estado })}
      onIrRespuestas={() => ir({ pestana: 'respuestas', filtroBandeja: 'pendientes' })}
      onCambio={() => void cargar()}
    />
  ) : destino.pestana === 'ofertas' ? (
    <Ofertas
      key={`ofertas-${destino.visita}`}
      ofertas={ofertas}
      cvs={cvs}
      filtroInicial={destino.filtroOfertas}
      onCambio={() => void cargar()}
    />
  ) : (
    <Actualizaciones
      key={`bandeja-${destino.visita}`}
      actualizaciones={clasificadas}
      cvs={cvs}
      filtroInicial={destino.filtroBandeja}
      onCambio={() => void cargar()}
    />
  )

  return (
    <div className="min-h-svh pb-24 sm:pb-0">
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-noche-950/70 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-brand-500 to-fuchsia-600 text-sm shadow-lg shadow-brand-900/50">
              ✦
            </span>
            <h1 className="truncate text-base font-semibold tracking-tight text-white sm:text-lg">
              Mis Ofertas <span className="text-brand-300">Laborales</span>
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              onClick={() => void sincronizar()}
              disabled={sincronizando}
              className="boton-principal px-3 py-2 sm:px-4"
            >
              {sincronizando ? (
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
              ) : (
                <span aria-hidden>⟳</span>
              )}
              <span className="hidden sm:inline">
                {sincronizando ? 'Sincronizando…' : 'Sincronizar Gmail'}
              </span>
              <span className="sm:hidden">{sincronizando ? '…' : 'Sync'}</span>
            </button>
            <button
              onClick={salir}
              className="rounded-lg px-2.5 py-2 text-sm font-medium text-noche-400 transition hover:bg-white/5 hover:text-white"
            >
              Salir
            </button>
          </div>
        </div>

        {/* Pestañas superiores: solo en pantallas grandes. En el móvil la
            navegación vive abajo, al alcance del pulgar. */}
        <nav className="mx-auto hidden max-w-5xl gap-1 px-6 sm:flex">
          {PESTANAS.map(({ valor, texto }) => {
            const activa = destino.pestana === valor
            const contador = contadorDe(valor)
            return (
              <button
                key={valor}
                onClick={() => ir({ pestana: valor })}
                className={`relative flex items-center gap-2 px-3 py-3 text-sm font-medium transition ${
                  activa ? 'text-white' : 'text-noche-400 hover:text-noche-200'
                }`}
              >
                {texto}
                {contador > 0 && (
                  <span
                    className={`rounded-full px-1.5 text-xs font-semibold tabular-nums ${
                      activa ? 'bg-brand-500 text-white' : 'bg-white/10 text-noche-300'
                    }`}
                  >
                    {contador}
                  </span>
                )}
                {activa && (
                  <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-gradient-to-r from-brand-500 to-fuchsia-500" />
                )}
              </button>
            )
          })}
        </nav>
      </header>

      <main className="mx-auto max-w-5xl space-y-4 px-4 py-6 sm:px-6 sm:py-8">
        <AvisoInstalar />
        {aviso && (
          <p className="animate-aparecer rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
            {aviso}
          </p>
        )}
        {error && (
          <p className="animate-aparecer rounded-xl border border-rose-400/25 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {error}
          </p>
        )}
        {contenido}
      </main>

      {/* Barra inferior del móvil: flotante y con cristal, para que el
          contenido siga viéndose por debajo al hacer scroll. */}
      <nav className="fixed inset-x-3 bottom-3 z-30 grid grid-cols-3 gap-1 rounded-2xl border border-white/10 bg-noche-900/85 p-1.5 shadow-2xl backdrop-blur-xl sm:hidden">
        {PESTANAS.map(({ valor, texto, icono }) => {
          const activa = destino.pestana === valor
          const contador = contadorDe(valor)
          return (
            <button
              key={valor}
              onClick={() => ir({ pestana: valor })}
              className={`relative flex flex-col items-center gap-0.5 rounded-xl py-2 text-xs font-medium transition ${
                activa
                  ? 'bg-gradient-to-br from-brand-600 to-fuchsia-600 text-white shadow-lg shadow-brand-900/50'
                  : 'text-noche-400'
              }`}
            >
              <span className="text-base leading-none" aria-hidden>
                {icono}
              </span>
              {texto}
              {contador > 0 && (
                <span
                  className={`absolute right-1.5 top-1 min-w-[1.1rem] rounded-full px-1 text-[10px] font-semibold leading-4 tabular-nums ${
                    activa ? 'bg-white/25 text-white' : 'bg-brand-500 text-white'
                  }`}
                >
                  {contador}
                </span>
              )}
            </button>
          )
        })}
      </nav>
    </div>
  )
}

export default App
