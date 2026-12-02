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

/* --------------------------- Tecnologías nuevas -------------------------- */

/**
 * Tecnologías frecuentes en ofertas que la IA tiende a «colar» en una viñeta
 * aunque ese proyecto no las usara. Se suman a las del propio CV.
 */
const TECNOLOGIAS_FRECUENTES = [
  'TypeScript', 'JavaScript', 'WhatsApp', 'Node.js', 'NodeJS', 'Express', 'Docker', 'Kubernetes',
  'AWS', 'GCP', 'Google Cloud', 'Vue', 'Next.js', 'NestJS', 'Django', 'Flask', 'Laravel', 'PHP',
  'Kotlin', 'Swift', 'Flutter', 'MongoDB', 'PostgreSQL', 'Redis', 'GraphQL', 'Terraform',
  'Jenkins', 'Jira', 'Scrum', 'Figma', 'Tableau', 'SAP', 'Salesforce', 'OpenAI', 'ChatGPT',
  'TensorFlow', 'PyTorch', 'Power BI', 'Excel', 'Angular', 'React', 'Python', 'Java', 'C#',
  '.NET', 'SQL Server', 'MySQL', 'Firebase', 'Azure', 'FastAPI', 'Spring Boot', 'n8n', 'DeepSeek',
  'Tailwind', 'HTML', 'CSS', 'Git', 'Linux',
]

const minusculasSinTildes = (texto: string): string =>
  texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Todas las tecnologías conocidas: las del CV (incluidas las de paréntesis) y las frecuentes. */
function vocabularioTecnico(base: CVEstructurado): string[] {
  const delCV = base.habilidades.flatMap((h) =>
    separarHabilidades(h.items).flatMap((x) => [x, ...(x.match(/\(([^)]+)\)/)?.[1].split(/[,/]/) ?? [])]),
  )
  const terminos = [...delCV, ...TECNOLOGIAS_FRECUENTES]
    .map((t) => minusculasSinTildes(t.replace(/\(.*\)/, '').trim()))
    .filter((t) => t.length >= 2)
  return [...new Set(terminos)]
}

const mencionaTecnologia = (texto: string, termino: string): boolean =>
  new RegExp(
    `(^|[^a-z0-9])${termino.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`,
  ).test(minusculasSinTildes(texto))

/** `true` si el texto no menciona ninguna tecnología ausente de la referencia. */
const sinTecnologiasNuevas = (texto: string, referencia: string, vocabulario: string[]) =>
  vocabulario.every((t) => !mencionaTecnologia(texto, t) || mencionaTecnologia(referencia, t))

/** Un texto reescrito es aceptable si no trae cifras ni tecnologías nuevas. */
const esReescrituraValida = (texto: string, referencia: string, vocabulario: string[]) =>
  sinCifrasNuevas(texto, referencia) && sinTecnologiasNuevas(texto, referencia, vocabulario)

/** Viñeta tal como la devuelve la IA: el número de la original y su nuevo texto. */
interface VinietaPropuesta {
  n?: unknown
  texto?: unknown
}

/**
 * Combina un ítem del CV base con su versión adaptada.
 *
 * Los datos de hecho salen del base. De la IA se toma el orden de las viñetas
 * y su redacción, viñeta a viñeta: si una reescritura trae cifras o
 * tecnologías que ese ítem no tenía, se usa la original. Ninguna viñeta se
 * pierde: las que la IA no devolvió se añaden al final tal cual.
 */
function sanearItem(
  base: ItemCV,
  adaptado: (Partial<Omit<ItemCV, 'vinietas'>> & { vinietas?: unknown }) | undefined,
  vocabulario: string[],
): ItemCV {
  const referencia = textoDeItem(base)
  const resultado: ItemCV = { ...base, vinietas: [...base.vinietas] }
  if (!adaptado) return resultado

  if (esTexto(adaptado.descripcion) && base.descripcion) {
    if (esReescrituraValida(adaptado.descripcion, referencia, vocabulario)) {
      resultado.descripcion = adaptado.descripcion.trim()
    }
  }

  if (Array.isArray(adaptado.vinietas) && base.vinietas.length > 0) {
    const usadas = new Set<number>()
    const vinietas: string[] = []
    for (const propuesta of adaptado.vinietas as VinietaPropuesta[]) {
      const indice = Number(propuesta?.n) - 1
      if (!Number.isInteger(indice) || indice < 0 || indice >= base.vinietas.length) continue
      if (usadas.has(indice)) continue
      usadas.add(indice)
      const original = base.vinietas[indice]
      const texto = esTexto(propuesta.texto) ? propuesta.texto.trim() : ''
      // Se compara con la viñeta original y el resto del ítem (título, detalle).
      vinietas.push(texto && esReescrituraValida(texto, referencia, vocabulario) ? texto : original)
    }
    base.vinietas.forEach((original, indice) => {
      if (!usadas.has(indice)) vinietas.push(original)
    })
    resultado.vinietas = vinietas
  }

  return resultado
}

/**
 * Reconstruye el CV adaptado a partir del base para que la IA no pueda
 * inventar experiencia, estudios, fechas, cifras ni tecnologías.
 *
 * Lo que sí respeta de la IA: el resumen reescrito, el orden de los ítems,
 * viñetas y habilidades, y la redacción de descripciones y viñetas.
 *
 * Nunca se pierde contenido: un CV adaptado REORGANIZA, no recorta. Los ítems
 * y viñetas que la IA omita se añaden al final de su sección tal cual.
 */
export function sanearCVAdaptado(base: CVEstructurado, adaptado: unknown): CVEstructurado {
  const propuesta = (typeof adaptado === 'object' && adaptado !== null ? adaptado : {}) as Partial<
    CVEstructurado
  >
  const vocabulario = vocabularioTecnico(base)

  // Resumen: sin cifras que no estuvieran ya en el resumen original (comparar
  // con todo el CV dejaría pasar «8 años de experiencia» solo porque un 8
  // aparece en alguna fecha) y sin tecnologías ausentes de todo el CV.
  const resumen =
    esTexto(propuesta.resumen) &&
    sinCifrasNuevas(propuesta.resumen, base.resumen) &&
    sinTecnologiasNuevas(propuesta.resumen, cvComoTexto(base), vocabulario)
      ? propuesta.resumen.trim()
      : base.resumen

  // Secciones: en el orden del base; dentro, en el orden que proponga la IA.
  const seccionesPropuestas = Array.isArray(propuesta.secciones) ? propuesta.secciones : []
  const secciones: SeccionCV[] = base.secciones.map((seccionBase) => {
    const propuestaSeccion = seccionesPropuestas.find((s) => s?.clave === seccionBase.clave)
    const itemsBase = new Map(seccionBase.items.map((item) => [claveItem(item), item]))

    if (!propuestaSeccion || !Array.isArray(propuestaSeccion.items)) {
      return {
        ...seccionBase,
        items: seccionBase.items.map((i) => sanearItem(i, undefined, vocabulario)),
      }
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
      items.push(sanearItem(original, itemPropuesto, vocabulario))
    }

    // Nada se elimina: lo que la IA omitió va al final de la sección, tal cual.
    for (const [clave, original] of itemsBase) {
      if (!usados.has(clave)) items.push(sanearItem(original, undefined, vocabulario))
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
export function cvComoTexto(cv: CVEstructurado, { numerarVinietas = false } = {}): string {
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
      item.vinietas.forEach((vinieta, i) =>
        lineas.push(numerarVinietas ? `  [${i + 1}] ${vinieta}` : `  • ${vinieta}`),
      )
    }
  }
  lineas.push('', 'HABILIDADES')
  for (const h of cv.habilidades) lineas.push(`${h.categoria}: ${h.items}`)
  lineas.push('', `IDIOMAS: ${cv.idiomas}`)
  return lineas.join('\n')
}
