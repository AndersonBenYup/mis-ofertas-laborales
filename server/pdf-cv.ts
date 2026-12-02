/**
 * Convierte un `CVEstructurado` en un PDF sobrio de estilo Harvard: una
 * columna, títulos de sección con filete, fechas alineadas a la derecha.
 *
 * Usa las fuentes estándar de PDF (Helvetica), que no hay que incrustar y que
 * cubren el español (tildes, ñ, ¿¡). Los pocos símbolos que no admiten, como
 * «≥», se sustituyen por equivalentes en vez de romper la generación.
 */

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import type { CVEstructurado, ItemCV } from '../shared/types.js'

const ANCHO = 595.28 // A4
const ALTO = 841.89
const MARGEN_X = 48
const MARGEN_Y = 46
const ANCHO_UTIL = ANCHO - MARGEN_X * 2

const NEGRO = rgb(0.1, 0.1, 0.12)
const GRIS = rgb(0.35, 0.35, 0.4)

/** Sustitutos para símbolos que la codificación WinAnsi no tiene. */
const SUSTITUTOS: Record<string, string> = {
  '≥': '>=',
  '≤': '<=',
  '→': '->',
  '←': '<-',
  '✓': '-',
  '★': '*',
  ' ': ' ',
}

interface Fuentes {
  normal: PDFFont
  negrita: PDFFont
  cursiva: PDFFont
}

class Maquetador {
  private readonly doc: PDFDocument
  private readonly fuentes: Fuentes
  private pagina: PDFPage
  private y = ALTO - MARGEN_Y
  private readonly admitidos = new Map<string, boolean>()

  constructor(doc: PDFDocument, fuentes: Fuentes) {
    this.doc = doc
    this.fuentes = fuentes
    this.pagina = doc.addPage([ANCHO, ALTO])
  }

  /** Deja el texto solo con caracteres que la fuente sabe dibujar. */
  limpiar(texto: string): string {
    let resultado = ''
    for (const caracter of texto.replace(/[\r\t]/g, ' ')) {
      const sustituto = SUSTITUTOS[caracter]
      if (sustituto !== undefined) {
        resultado += sustituto
        continue
      }
      let valido = this.admitidos.get(caracter)
      if (valido === undefined) {
        try {
          this.fuentes.normal.encodeText(caracter)
          valido = true
        } catch {
          valido = false
        }
        this.admitidos.set(caracter, valido)
      }
      resultado += valido ? caracter : '?'
    }
    return resultado
  }

  /** Reserva espacio vertical; si no cabe, salta de página. */
  private reservar(alto: number): void {
    if (this.y - alto < MARGEN_Y) {
      this.pagina = this.doc.addPage([ANCHO, ALTO])
      this.y = ALTO - MARGEN_Y
    }
  }

  espacio(alto: number): void {
    this.y -= alto
  }

  /** Corta un texto en líneas que caben en `ancho`. */
  private partir(texto: string, fuente: PDFFont, tamano: number, ancho: number): string[] {
    const lineas: string[] = []
    for (const parrafo of this.limpiar(texto).split('\n')) {
      let actual = ''
      for (const palabra of parrafo.split(/\s+/).filter(Boolean)) {
        const prueba = actual ? `${actual} ${palabra}` : palabra
        if (fuente.widthOfTextAtSize(prueba, tamano) <= ancho || !actual) {
          actual = prueba
        } else {
          lineas.push(actual)
          actual = palabra
        }
      }
      lineas.push(actual)
    }
    return lineas
  }

  /** Párrafo con ajuste de línea. */
  parrafo(
    texto: string,
    opciones: { fuente?: PDFFont; tamano?: number; sangria?: number; color?: typeof NEGRO } = {},
  ): void {
    const fuente = opciones.fuente ?? this.fuentes.normal
    const tamano = opciones.tamano ?? 9.5
    const sangria = opciones.sangria ?? 0
    const interlineado = tamano * 1.32
    for (const linea of this.partir(texto, fuente, tamano, ANCHO_UTIL - sangria)) {
      this.reservar(interlineado)
      this.y -= interlineado
      this.pagina.drawText(linea, {
        x: MARGEN_X + sangria,
        y: this.y,
        size: tamano,
        font: fuente,
        color: opciones.color ?? NEGRO,
      })
    }
  }

  /** Línea centrada (nombre y contacto). */
  centrado(texto: string, fuente: PDFFont, tamano: number, color = NEGRO): void {
    for (const linea of this.partir(texto, fuente, tamano, ANCHO_UTIL)) {
      const interlineado = tamano * 1.3
      this.reservar(interlineado)
      this.y -= interlineado
      const ancho = fuente.widthOfTextAtSize(linea, tamano)
      this.pagina.drawText(linea, {
        x: (ANCHO - ancho) / 2,
        y: this.y,
        size: tamano,
        font: fuente,
        color,
      })
    }
  }

  /** Título de sección en mayúsculas con un filete debajo. */
  tituloSeccion(texto: string): void {
    this.reservar(30)
    this.y -= 14
    this.pagina.drawText(this.limpiar(texto.toUpperCase()), {
      x: MARGEN_X,
      y: this.y,
      size: 10.5,
      font: this.fuentes.negrita,
      color: NEGRO,
    })
    this.y -= 4
    this.pagina.drawLine({
      start: { x: MARGEN_X, y: this.y },
      end: { x: ANCHO - MARGEN_X, y: this.y },
      thickness: 0.7,
      color: NEGRO,
    })
    this.y -= 2
  }

  /** Cabecera de un ítem: título (y organización) a la izquierda, fechas a la derecha. */
  cabeceraItem(item: ItemCV): void {
    const tamano = 10
    const periodo = item.periodo ? this.limpiar(item.periodo) : ''
    const anchoPeriodo = periodo ? this.fuentes.normal.widthOfTextAtSize(periodo, tamano) + 12 : 0
    const titulo = item.organizacion ? `${item.titulo} — ${item.organizacion}` : item.titulo
    const lineas = this.partir(titulo, this.fuentes.negrita, tamano, ANCHO_UTIL - anchoPeriodo)

    this.reservar(tamano * 1.4 * lineas.length + 20)
    this.y -= 5
    lineas.forEach((linea, indice) => {
      this.y -= tamano * 1.3
      this.pagina.drawText(linea, {
        x: MARGEN_X,
        y: this.y,
        size: tamano,
        font: this.fuentes.negrita,
        color: NEGRO,
      })
      if (indice === 0 && periodo) {
        this.pagina.drawText(periodo, {
          x: ANCHO - MARGEN_X - (anchoPeriodo - 12),
          y: this.y,
          size: tamano,
          font: this.fuentes.normal,
          color: NEGRO,
        })
      }
    })
  }

  /** Viñeta con sangría francesa. */
  vinieta(texto: string): void {
    const tamano = 9.5
    const interlineado = tamano * 1.32
    const lineas = this.partir(texto, this.fuentes.normal, tamano, ANCHO_UTIL - 14)
    lineas.forEach((linea, indice) => {
      this.reservar(interlineado)
      this.y -= interlineado
      if (indice === 0) {
        this.pagina.drawText('•', {
          x: MARGEN_X + 3,
          y: this.y,
          size: tamano,
          font: this.fuentes.normal,
          color: NEGRO,
        })
      }
      this.pagina.drawText(linea, {
        x: MARGEN_X + 14,
        y: this.y,
        size: tamano,
        font: this.fuentes.normal,
        color: NEGRO,
      })
    })
  }

  /** «Categoría: lista», con la categoría en negrita. */
  etiquetaYTexto(etiqueta: string, texto: string): void {
    const tamano = 9.5
    const prefijo = this.limpiar(`${etiqueta}: `)
    const anchoPrefijo = this.fuentes.negrita.widthOfTextAtSize(prefijo, tamano)
    const lineas = this.partir(texto, this.fuentes.normal, tamano, ANCHO_UTIL - anchoPrefijo)
    lineas.forEach((linea, indice) => {
      this.reservar(tamano * 1.32)
      this.y -= tamano * 1.32
      if (indice === 0) {
        this.pagina.drawText(prefijo, {
          x: MARGEN_X,
          y: this.y,
          size: tamano,
          font: this.fuentes.negrita,
          color: NEGRO,
        })
      }
      this.pagina.drawText(linea, {
        x: MARGEN_X + anchoPrefijo,
        y: this.y,
        size: tamano,
        font: this.fuentes.normal,
        color: NEGRO,
      })
    })
  }
}

/** Genera el PDF del CV. */
export async function generarPdfCV(cv: CVEstructurado): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.setTitle(`CV — ${cv.nombre}`)
  doc.setAuthor(cv.nombre)
  doc.setCreator('Mis Ofertas Laborales')

  const fuentes: Fuentes = {
    normal: await doc.embedFont(StandardFonts.Helvetica),
    negrita: await doc.embedFont(StandardFonts.HelveticaBold),
    cursiva: await doc.embedFont(StandardFonts.HelveticaOblique),
  }
  const m = new Maquetador(doc, fuentes)

  m.centrado(cv.nombre, fuentes.negrita, 17)
  m.espacio(2)
  for (const linea of cv.contacto) m.centrado(linea, fuentes.normal, 9, GRIS)

  if (cv.resumen.trim()) {
    m.tituloSeccion('Perfil')
    m.espacio(2)
    m.parrafo(cv.resumen)
  }

  for (const seccion of cv.secciones) {
    if (seccion.items.length === 0) continue
    m.tituloSeccion(seccion.titulo)
    for (const item of seccion.items) {
      m.cabeceraItem(item)
      if (item.detalle) m.parrafo(item.detalle, { fuente: fuentes.cursiva, tamano: 9, color: GRIS })
      if (item.descripcion) m.parrafo(item.descripcion)
      for (const vinieta of item.vinietas) m.vinieta(vinieta)
    }
  }

  if (cv.habilidades.length > 0) {
    m.tituloSeccion('Conocimientos de Software')
    m.espacio(2)
    for (const h of cv.habilidades) m.etiquetaYTexto(h.categoria, h.items)
  }

  if (cv.idiomas.trim()) {
    m.tituloSeccion('Idiomas')
    m.espacio(2)
    m.parrafo(cv.idiomas)
  }

  return doc.save()
}
