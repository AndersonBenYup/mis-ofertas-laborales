import { correosEnTexto } from '../../shared/correos.js'
import type { CVEstructurado, Oferta, Pregunta, Preparacion } from '../../shared/types.js'
import { adaptarCV, archivoCVAdaptado, responderPreguntas } from '../cv-adaptado.js'
import { leerCVBase } from '../cv-base.js'
import { leerDescripcion } from '../descripcion.js'
import { fail, leerJson, metodoNoPermitido, ok, protegido } from '../http.js'
import { actualizarOferta, guardarPreparacion, obtenerOferta, obtenerPreparacion } from '../store.js'

/** Máximo de preguntas por petición: más que esto es casi seguro un error al pegar. */
const MAXIMO_PREGUNTAS = 15

const esTexto = (valor: unknown): valor is string => typeof valor === 'string'

/**
 * Comprueba la forma de un CV editado en la app. No revalida el contenido
 * contra el CV base: lo que escribes tú a mano es responsabilidad tuya.
 */
function esCVEstructurado(valor: unknown): valor is CVEstructurado {
  const cv = valor as CVEstructurado
  return (
    typeof valor === 'object' &&
    valor !== null &&
    esTexto(cv.nombre) &&
    Array.isArray(cv.contacto) &&
    esTexto(cv.resumen) &&
    Array.isArray(cv.secciones) &&
    cv.secciones.every((s) => esTexto(s?.titulo) && Array.isArray(s?.items)) &&
    Array.isArray(cv.habilidades) &&
    esTexto(cv.idiomas)
  )
}

const esListaDePreguntas = (valor: unknown): valor is Pregunta[] =>
  Array.isArray(valor) &&
  valor.length <= 50 &&
  valor.every((p) => esTexto((p as Pregunta)?.pregunta) && esTexto((p as Pregunta)?.respuesta))

/**
 * Preparación de la postulación a una oferta.
 *
 * GET  /api/preparacion/:id                 — lo guardado (o una preparación vacía)
 * GET  /api/preparacion/:id?formato=pdf     — PDF del CV adaptado
 * GET  /api/preparacion/:id?formato=base    — el CV base, para empezar a editar a mano
 * PUT  /api/preparacion/:id                 — guarda descripción, CV y preguntas editados
 * POST /api/preparacion/:id  { accion }     — operaciones con la web o con la IA:
 *   - 'descripcion'                          lee la descripción desde el enlace
 *   - 'cv', instrucciones?                   adapta el CV a la oferta
 *   - 'respuestas', preguntas[], instrucciones?  responde las preguntas
 */
export const preparacion = protegido(async (req) => {
  const url = new URL(req.url)
  const id = url.pathname.split('/').filter(Boolean).pop()
  if (!id || id === 'preparacion') return fail(400, 'Falta el id de la oferta en la ruta')

  const oferta = await obtenerOferta(id)
  if (!oferta) return fail(404, `No existe la oferta ${id}`)

  const actual = await obtenerPreparacion(id)

  /** Guarda y mantiene al día la marca «CV adaptado» de la oferta. */
  const guardar = async (cambios: Partial<Preparacion>): Promise<Preparacion> => {
    const guardada = await guardarPreparacion({ ...actual, ...cambios, ofertaId: id })
    const cambiosOferta: Partial<Oferta> = {}
    const tieneCV = guardada.cv !== null
    if (Boolean(oferta.cvAdaptado) !== tieneCV) cambiosOferta.cvAdaptado = tieneCV
    // Si la descripción deja un correo («envía tu CV a…»), la oferta se puede
    // postular por correo: se guarda como contacto si aún no tenía uno.
    if (cambios.descripcion && !oferta.correoContacto) {
      const [correo] = correosEnTexto(cambios.descripcion)
      if (correo) cambiosOferta.correoContacto = correo
    }
    if (Object.keys(cambiosOferta).length > 0) await actualizarOferta(id, cambiosOferta)
    return guardada
  }

  if (req.method === 'GET') {
    const formato = url.searchParams.get('formato')
    if (formato === 'base') return ok(await leerCVBase())
    if (formato === 'pdf') {
      const archivo = await archivoCVAdaptado(oferta, actual)
      return new Response(new Uint8Array(archivo.contenido), {
        headers: {
          'content-type': 'application/pdf',
          'content-disposition': `attachment; filename="${archivo.nombre}"`,
          'cache-control': 'no-store',
        },
      })
    }
    return ok(actual)
  }

  const cuerpo = await leerJson(req)
  if (!cuerpo) return fail(400, 'Cuerpo JSON inválido')

  if (req.method === 'PUT') {
    const cambios: Partial<Preparacion> = {}

    if (cuerpo.descripcion !== undefined) {
      if (!esTexto(cuerpo.descripcion)) return fail(400, 'descripcion debe ser texto')
      cambios.descripcion = cuerpo.descripcion.slice(0, 20_000)
      cambios.fuenteDescripcion = 'pegada'
    }
    if (cuerpo.cv !== undefined) {
      if (cuerpo.cv !== null && !esCVEstructurado(cuerpo.cv)) {
        return fail(400, 'El CV no tiene el formato esperado')
      }
      cambios.cv = cuerpo.cv
    }
    if (cuerpo.preguntas !== undefined) {
      if (!esListaDePreguntas(cuerpo.preguntas)) return fail(400, 'preguntas no es válida')
      cambios.preguntas = cuerpo.preguntas
    }

    return ok(await guardar(cambios))
  }

  if (req.method === 'POST') {
    const instrucciones = esTexto(cuerpo.instrucciones) ? cuerpo.instrucciones : undefined

    if (cuerpo.accion === 'descripcion') {
      if (!oferta.url) return fail(422, 'Esta oferta no tiene enlace: pega la descripción a mano.')
      const descripcion = await leerDescripcion(oferta.url)
      if (!descripcion) {
        return fail(
          422,
          `No se pudo leer la oferta desde ${new URL(oferta.url).hostname}${
            oferta.fuente === 'LinkedIn' ? ' (LinkedIn pide iniciar sesión)' : ''
          }. Ábrela, copia la descripción y pégala aquí.`,
        )
      }
      return ok(await guardar({ descripcion, fuenteDescripcion: 'auto' }))
    }

    if (cuerpo.accion === 'cv') {
      const cv = await adaptarCV(oferta, actual, instrucciones)
      return ok(await guardar({ cv }))
    }

    if (cuerpo.accion === 'respuestas') {
      const preguntas = Array.isArray(cuerpo.preguntas)
        ? cuerpo.preguntas.filter(esTexto).map((p) => p.trim()).filter(Boolean)
        : []
      if (preguntas.length === 0) return fail(400, 'Escribe al menos una pregunta')
      if (preguntas.length > MAXIMO_PREGUNTAS) {
        return fail(400, `Como máximo ${MAXIMO_PREGUNTAS} preguntas a la vez`)
      }
      const respondidas = await responderPreguntas(oferta, actual, preguntas, instrucciones)
      // Se conservan las ya respondidas: una pregunta repetida se sustituye en
      // su sitio (así se puede rehacer una sola) y las nuevas van al final.
      const porTexto = new Map(respondidas.map((p) => [p.pregunta, p]))
      const existentes = new Set(actual.preguntas.map((p) => p.pregunta))
      const combinadas = [
        ...actual.preguntas.map((p) => porTexto.get(p.pregunta) ?? p),
        ...respondidas.filter((p) => !existentes.has(p.pregunta)),
      ]
      return ok(await guardar({ preguntas: combinadas }))
    }

    return fail(400, "accion debe ser 'descripcion', 'cv' o 'respuestas'")
  }

  return metodoNoPermitido(['GET', 'PUT', 'POST'])
})
