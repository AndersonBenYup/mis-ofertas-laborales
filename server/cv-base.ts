/**
 * CV base en datos (`assets/cv-base.json`) y la red de seguridad que impide
 * que la IA invente nada al adaptarlo.
 *
 * El prompt ya prohíbe inventar, pero los modelos gratuitos no siempre
 * obedecen. Por eso `sanearCVAdaptado` reconstruye el CV adaptado a partir del
 * base: los datos de hecho (puestos, empresas, fechas, estudios, contacto)
 * salen SIEMPRE del base, y de la IA solo se aceptan textos reescritos que no
 * introduzcan cifras ni tecnologías que no estuvieran ya en tu CV.
 */

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import type { CVEstructurado, ItemCV, SeccionCV } from '../shared/types.js'

const RUTA_CV_BASE = 'assets/cv-base.json'

/** Secciones que nunca se pueden quitar del CV, aunque la IA lo intente. */
const SECCIONES_OBLIGATORIAS = new Set(['experiencia', 'educacion'])

/**
 * Lee el CV base.
 *
 * @throws Error si el archivo no existe o le faltan nombre y secciones.
 */
export async function leerCVBase(): Promise<CVEstructurado> {
  let crudo: string
  try {
    crudo = await readFile(path.join(process.cwd(), RUTA_CV_BASE), 'utf8')
  } catch {
    throw new Error(
      `Falta ${RUTA_CV_BASE}. Copia assets/cv-base.ejemplo.json a assets/cv-base.json y rellénalo con tu CV real.`,
    )
  }

  let datos: CVEstructurado
  try {
    datos = JSON.parse(crudo) as CVEstructurado
  } catch {
    throw new Error(`${RUTA_CV_BASE} no es JSON válido.`)
  }

  if (!datos.nombre?.trim() || !Array.isArray(datos.secciones)) {
    throw new Error(`${RUTA_CV_BASE} necesita al menos "nombre" y "secciones".`)
  }
  return datos
}

/* -------------------------------------------------------------------------- */
/*                       Validación de lo que devuelve la IA                  */
/* -------------------------------------------------------------------------- */

const normalizar = (texto: string): string =>
  texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

/** Clave con la que se reconoce un ítem aunque la IA lo haya reordenado. */
const claveItem = (item: Pick<ItemCV, 'titulo' | 'organizacion'>): string =>
  normalizar(`${item.titulo}|${item.organizacion ?? ''}`)

/** Todas las cifras de un texto (años, porcentajes, horas, notas…). */
const cifras = (texto: string): string[] => texto.match(/\d+(?:[.,]\d+)?/g) ?? []

/**
 * `true` si el texto no trae ninguna cifra que no exista en la referencia.
 *
 * Es la forma más barata de detectar lo que más daño hace en un CV inventado:
 * años de experiencia, porcentajes de mejora o tamaños de equipo falsos.
 */
const sinCifrasNuevas = (texto: string, referencia: string): boolean => {
  const conocidas = new Set(cifras(referencia))
  return cifras(texto).every((cifra) => conocidas.has(cifra))
}

const textoDeItem = (item: ItemCV): string =>
  [item.titulo, item.organizacion, item.periodo, item.detalle, item.descripcion, ...item.vinietas]
    .filter(Boolean)
    .join(' ')

/** Separa una lista de habilidades por comas, respetando los paréntesis. */
function separarHabilidades(lista: string): string[] {
  const partes: string[] = []
  let actual = ''
  let profundidad = 0
  for (const caracter of lista) {
    if (caracter === '(') profundidad++
    if (caracter === ')') profundidad = Math.max(0, profundidad - 1)
    if (caracter === ',' && profundidad === 0) {
      partes.push(actual.trim())
      actual = ''
    } else {
      actual += caracter
    }
  }
  if (actual.trim()) partes.push(actual.trim())
  return partes.filter(Boolean)
}

const esTexto = (valor: unknown): valor is string =>
  typeof valor === 'string' && valor.trim().length > 0

/**
 * Combina un ítem del CV base con su versión adaptada: los datos de hecho
 * salen del base y solo se aceptan textos sin cifras nuevas.
 */
function sanearItem(base: ItemCV, adaptado: Partial<ItemCV> | undefined): ItemCV {
  const referencia = textoDeItem(base)
  const resultado: ItemCV = { ...base, vinietas: [...base.vinietas] }
  if (!adaptado) return resultado

  if (esTexto(adaptado.descripcion) && base.descripcion) {
    if (sinCifrasNuevas(adaptado.descripcion, referencia)) {
      resultado.descripcion = adaptado.descripcion.trim()
    }
  }

  if (Array.isArray(adaptado.vinietas)) {
    const validas = adaptado.vinietas
      .filter(esTexto)
      .map((v) => v.trim())
      .filter((v) => sinCifrasNuevas(v, referencia))
    // Nunca más viñetas que el original: más viñetas significa contenido nuevo.
    if (validas.length > 0) resultado.vinietas = validas.slice(0, base.vinietas.length)
  }

  return resultado
}

/**
 * Reconstruye el CV adaptado a partir del base para que la IA no pueda
 * inventar experiencia, estudios, fechas, cifras ni tecnologías.
 *
 * Lo que sí respeta de la IA: el resumen reescrito, el orden de los ítems y de
 * las habilidades, qué proyectos o cursos poco relevantes quita, y la
 * redacción de descripciones y viñetas.
 */
export function sanearCVAdaptado(base: CVEstructurado, adaptado: unknown): CVEstructurado {
  const propuesta = (typeof adaptado === 'object' && adaptado !== null ? adaptado : {}) as Partial<
    CVEstructurado
  >
  // Resumen: se acepta si no trae cifras que no estuvieran ya en el resumen
  // original. Compararlo con todo el CV dejaría pasar «8 años de experiencia»
  // solo porque un 8 aparece en alguna fecha.
  const resumen =
    esTexto(propuesta.resumen) && sinCifrasNuevas(propuesta.resumen, base.resumen)
      ? propuesta.resumen.trim()
      : base.resumen

  // Secciones: en el orden del base; dentro, en el orden que proponga la IA.
  const seccionesPropuestas = Array.isArray(propuesta.secciones) ? propuesta.secciones : []
  const secciones: SeccionCV[] = base.secciones.map((seccionBase) => {
    const propuestaSeccion = seccionesPropuestas.find((s) => s?.clave === seccionBase.clave)
    const itemsBase = new Map(seccionBase.items.map((item) => [claveItem(item), item]))

    if (!propuestaSeccion || !Array.isArray(propuestaSeccion.items)) {
      return { ...seccionBase, items: seccionBase.items.map((i) => sanearItem(i, undefined)) }
    }

    const usados = new Set<string>()
    const items: ItemCV[] = []
    for (const itemPropuesto of propuestaSeccion.items) {
      if (!itemPropuesto || !esTexto(itemPropuesto.titulo)) continue
      const clave = claveItem({
        titulo: itemPropuesto.titulo,
        organizacion: itemPropuesto.organizacion,
      })
      const original = itemsBase.get(clave)
      // Un ítem que no existe en el base es inventado: se descarta.
      if (!original || usados.has(clave)) continue
      usados.add(clave)
      items.push(sanearItem(original, itemPropuesto))
    }

    // Experiencia y educación se conservan enteras aunque la IA quite algo.
    if (SECCIONES_OBLIGATORIAS.has(seccionBase.clave)) {
      for (const [clave, original] of itemsBase) {
        if (!usados.has(clave)) items.push(sanearItem(original, undefined))
      }
    }

    return { ...seccionBase, items }
  })

  // Habilidades: solo las que ya estaban en el CV base, en el orden propuesto.
  const conocidas = new Set(
    base.habilidades.flatMap((h) => separarHabilidades(h.items)).map(normalizar),
  )
  const categoriasBase = new Map(base.habilidades.map((h) => [normalizar(h.categoria), h]))
  const habilidadesPropuestas = Array.isArray(propuesta.habilidades) ? propuesta.habilidades : []
  const habilidades = habilidadesPropuestas
    .map((h) => {
      const original = h && esTexto(h.categoria) ? categoriasBase.get(normalizar(h.categoria)) : null
      if (!original || !esTexto(h.items)) return null
      const items = separarHabilidades(h.items).filter((x) => conocidas.has(normalizar(x)))
      return items.length > 0 ? { categoria: original.categoria, items: items.join(', ') } : null
    })
    .filter((h): h is NonNullable<typeof h> => h !== null)

  return {
    nombre: base.nombre,
    contacto: base.contacto,
    resumen,
    secciones,
    habilidades: habilidades.length > 0 ? habilidades : base.habilidades,
    idiomas: base.idiomas,
  }
}

/** Texto plano del CV, para incrustarlo en un prompt. */
export function cvComoTexto(cv: CVEstructurado): string {
  const lineas = [cv.nombre, ...cv.contacto, '', 'RESUMEN', cv.resumen]
  for (const seccion of cv.secciones) {
    if (seccion.items.length === 0) continue
    lineas.push('', seccion.titulo.toUpperCase())
    for (const item of seccion.items) {
      lineas.push(
        `- ${[item.titulo, item.organizacion, item.periodo].filter(Boolean).join(' | ')}`,
      )
      if (item.detalle) lineas.push(`  ${item.detalle}`)
      if (item.descripcion) lineas.push(`  ${item.descripcion}`)
      for (const vinieta of item.vinietas) lineas.push(`  • ${vinieta}`)
    }
  }
  lineas.push('', 'HABILIDADES')
  for (const h of cv.habilidades) lineas.push(`${h.categoria}: ${h.items}`)
  lineas.push('', `IDIOMAS: ${cv.idiomas}`)
  return lineas.join('\n')
}
