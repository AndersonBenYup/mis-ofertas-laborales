/**
 * Service worker de la PWA.
 *
 * Objetivo: que la app abra al instante y siga abriendo sin cobertura, pero
 * que los datos sean SIEMPRE los del servidor. Por eso hay dos reglas muy
 * distintas según lo que se pida:
 *
 *   /api/*          → no se toca. Ni se intercepta ni se guarda.
 *   navegaciones    → red primero, y si no hay red, la copia guardada.
 *   resto de GET    → caché primero, y se refresca por detrás.
 *
 * Escrito a mano y sin Workbox: son cuarenta líneas y así no entra un build
 * step nuevo ni una dependencia más al proyecto.
 */

// Súbelo al cambiar esta estrategia; al activarse borra las cachés anteriores.
const VERSION = 'v1'
const CACHE = `mis-ofertas-${VERSION}`

/** Lo mínimo para que la app arranque sin red. El resto se guarda al usarse. */
const BASE = ['/', '/index.html', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png']

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches
      .open(CACHE)
      // `addAll` falla entero si un solo archivo falla; se piden de una en una
      // para que un icono ausente no impida instalar el service worker.
      .then((cache) => Promise.allSettled(BASE.map((ruta) => cache.add(ruta))))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((claves) =>
        Promise.all(claves.filter((clave) => clave !== CACHE).map((clave) => caches.delete(clave))),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (evento) => {
  const peticion = evento.request
  if (peticion.method !== 'GET') return

  const url = new URL(peticion.url)
  if (url.origin !== self.location.origin) return

  // Las funciones nunca se cachean: devolverían ofertas viejas, y además
  // llevan la clave de acceso en una cabecera.
  if (url.pathname.startsWith('/api/')) return

  // Navegación: si hay red, manda la red. Si no, el index guardado — la app
  // arranca y ya avisará ella de que no pudo cargar los datos.
  // Las páginas legales (privacidad, términos) son HTML sueltos: se dejan pasar
  // a la red tal cual para no guardarlas en lugar del index de la app.
  if (peticion.mode === 'navigate' && /\.html$/.test(url.pathname) && url.pathname !== '/index.html') {
    return
  }

  if (peticion.mode === 'navigate') {
    evento.respondWith(
      fetch(peticion)
        .then((respuesta) => {
          const copia = respuesta.clone()
          caches.open(CACHE).then((cache) => cache.put('/index.html', copia))
          return respuesta
        })
        .catch(() => caches.match('/index.html').then((r) => r ?? Response.error())),
    )
    return
  }

  // Recursos estáticos: se sirve lo guardado al instante y se actualiza por
  // detrás para la próxima visita.
  evento.respondWith(
    caches.match(peticion).then((guardada) => {
      const desdeRed = fetch(peticion)
        .then((respuesta) => {
          if (respuesta.ok && respuesta.type === 'basic') {
            const copia = respuesta.clone()
            caches.open(CACHE).then((cache) => cache.put(peticion, copia))
          }
          return respuesta
        })
        .catch(() => guardada ?? Response.error())

      return guardada ?? desdeRed
    }),
  )
})
