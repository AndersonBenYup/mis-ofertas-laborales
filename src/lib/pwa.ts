/** Registro del service worker e instalación de la app. */

/**
 * Evento propietario de Chromium: se dispara cuando el navegador considera que
 * la app se puede instalar. No está en los tipos del DOM, así que se declara.
 */
interface EventoInstalacion extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/**
 * Registra el service worker.
 *
 * Solo en producción: en desarrollo un service worker sirviendo módulos
 * guardados hace que los cambios no se vean y cuesta horas darse cuenta.
 */
export function registrarServiceWorker(): void {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return

  // Si ya había un service worker controlando la página, que aparezca otro
  // significa que se desplegó una versión nueva: se recarga una vez para
  // cargarla. `habiaControlador` evita el bucle en la primera instalación,
  // donde el cambio de controlador es normal y no hay nada que recargar.
  const habiaControlador = navigator.serviceWorker.controller !== null
  let recargando = false

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!habiaControlador || recargando) return
    recargando = true
    window.location.reload()
  })

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((error: unknown) => {
      console.error('[pwa] no se pudo registrar el service worker:', error)
    })
  })
}

let pendiente: EventoInstalacion | null = null
const suscriptores = new Set<(disponible: boolean) => void>()

const avisar = (disponible: boolean) => {
  for (const suscriptor of suscriptores) suscriptor(disponible)
}

/**
 * Captura el evento de instalación en cuanto llega.
 *
 * Se engancha aquí, en el arranque del módulo, y no dentro de un componente:
 * el navegador lo dispara muy pronto, a veces antes de que React monte, y si
 * nadie lo escucha se pierde y ya no vuelve.
 */
export function escucharInstalacion(): void {
  window.addEventListener('beforeinstallprompt', (evento) => {
    // Sin esto Chrome muestra su propia barra; preferimos nuestro botón.
    evento.preventDefault()
    pendiente = evento as EventoInstalacion
    avisar(true)
  })

  window.addEventListener('appinstalled', () => {
    pendiente = null
    avisar(false)
  })
}

export const sePuedeInstalar = (): boolean => pendiente !== null

export function suscribirseAInstalacion(
  suscriptor: (disponible: boolean) => void,
): () => void {
  suscriptores.add(suscriptor)
  return () => {
    suscriptores.delete(suscriptor)
  }
}

/** Abre el diálogo del navegador. Devuelve `true` si el usuario aceptó. */
export async function instalar(): Promise<boolean> {
  if (!pendiente) return false

  const evento = pendiente
  // El evento es de un solo uso: se descarta antes de esperar la respuesta
  // para que un segundo clic no lo reutilice y lance un error.
  pendiente = null
  avisar(false)

  await evento.prompt()
  const { outcome } = await evento.userChoice
  return outcome === 'accepted'
}
