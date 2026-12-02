/**
 * Puente entre las páginas de los portales y tu app.
 *
 * Las peticiones a la app se hacen desde aquí, no desde la página del portal:
 * así la clave de acceso nunca queda expuesta al portal y no hace falta CORS
 * (la extensión tiene permiso sobre el dominio de la app).
 */

const POR_DEFECTO = { url: 'https://mis-ofertas-laborales.vercel.app', clave: '' }

async function config() {
  const guardada = await chrome.storage.local.get(['url', 'clave'])
  return { ...POR_DEFECTO, ...guardada }
}

async function pedir(ruta, { metodo = 'GET', cuerpo } = {}) {
  const { url, clave } = await config()
  if (!clave) throw new Error('Falta la clave de acceso: pulsa el icono de la extensión y configúrala.')
  const respuesta = await fetch(`${url.replace(/\/+$/, '')}${ruta}`, {
    method: metodo,
    headers: {
      'x-clave-acceso': clave,
      ...(cuerpo !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
  })
  if (respuesta.status === 401) throw new Error('La clave de acceso no es correcta.')
  return respuesta
}

async function pedirJson(ruta, opciones) {
  const respuesta = await pedir(ruta, opciones)
  const datos = await respuesta.json().catch(() => null)
  if (!datos) throw new Error(`La app no respondió bien (HTTP ${respuesta.status}). ¿Es correcta la URL?`)
  if (!datos.ok) throw new Error(datos.error || `HTTP ${respuesta.status}`)
  return datos.data
}

/** El PDF viaja en base64: los mensajes entre partes de la extensión son JSON. */
async function pdfAdaptado(ofertaId) {
  const respuesta = await pedir(`/api/preparacion/${encodeURIComponent(ofertaId)}?formato=pdf`)
  if (!respuesta.ok) {
    const datos = await respuesta.json().catch(() => null)
    throw new Error(datos?.error || `HTTP ${respuesta.status}`)
  }
  const nombre =
    /filename="([^"]+)"/.exec(respuesta.headers.get('content-disposition') || '')?.[1] ||
    'CV.pdf'
  const bytes = new Uint8Array(await respuesta.arrayBuffer())
  let binario = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return { nombre, base64: btoa(binario) }
}

const ACCIONES = {
  config: () => config(),
  guardarConfig: async ({ url, clave }) => {
    await chrome.storage.local.set({ url: url.trim() || POR_DEFECTO.url, clave: clave.trim() })
    return pedirJson('/api/ofertas').then((ofertas) => ({ ofertas: ofertas.length }))
  },
  ofertas: () => pedirJson('/api/ofertas'),
  preparacion: ({ ofertaId }) => pedirJson(`/api/preparacion/${encodeURIComponent(ofertaId)}`),
  pdf: ({ ofertaId }) => pdfAdaptado(ofertaId),
  // Responde con IA una pregunta leída de la página; se guarda con las demás.
  responder: ({ ofertaId, pregunta }) =>
    pedirJson(`/api/preparacion/${encodeURIComponent(ofertaId)}`, {
      metodo: 'POST',
      cuerpo: { accion: 'respuestas', preguntas: [pregunta] },
    }),
  postulada: ({ ofertaId, conCVAdaptado }) =>
    pedirJson(`/api/ofertas/${encodeURIComponent(ofertaId)}`, {
      metodo: 'PATCH',
      cuerpo: { estado: 'postulada', ...(conCVAdaptado ? { perfilEnviado: 'adaptado' } : {}) },
    }),
}

chrome.runtime.onMessage.addListener((mensaje, _remitente, responder) => {
  const accion = ACCIONES[mensaje?.tipo]
  if (!accion) return false
  accion(mensaje)
    .then((data) => responder({ ok: true, data }))
    .catch((error) => responder({ ok: false, error: error.message || String(error) }))
  return true // respuesta asíncrona
})
