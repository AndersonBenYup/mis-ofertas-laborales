#!/usr/bin/env node
/**
 * Genera los iconos PNG de la PWA en `public/`.
 *
 *   node scripts/generar-iconos.mjs
 *
 * Se dibujan por código en vez de guardar imágenes sueltas: así el icono
 * siempre coincide con la marca (el mismo degradado violeta → fucsia y la
 * misma estrella de cuatro puntas del encabezado), y cambiar el color es
 * cambiar una constante en vez de rehacer cuatro archivos a mano.
 *
 * Sin dependencias: el PNG se escribe a mano (IHDR + IDAT + IEND) usando el
 * `zlib` de Node. Instalar una librería de imágenes para cuatro cuadrados con
 * una estrella no sale a cuenta.
 */

import { deflateSync } from 'node:zlib'
import { writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const DESTINO = path.join(RAIZ, 'public')

/* --------------------------------------------------------------------------
 *                                  PNG
 * ------------------------------------------------------------------------ */

const TABLA_CRC = (() => {
  const tabla = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    tabla[n] = c >>> 0
  }
  return tabla
})()

function crc32(buffer) {
  let c = 0xffffffff
  for (const byte of buffer) c = TABLA_CRC[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function bloque(tipo, datos) {
  const longitud = Buffer.alloc(4)
  longitud.writeUInt32BE(datos.length)
  const cuerpo = Buffer.concat([Buffer.from(tipo, 'ascii'), datos])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(cuerpo))
  return Buffer.concat([longitud, cuerpo, crc])
}

/** Codifica un buffer RGBA (4 bytes por píxel) como PNG de 8 bits con alfa. */
function codificarPng(ancho, alto, rgba) {
  const cabecera = Buffer.alloc(13)
  cabecera.writeUInt32BE(ancho, 0)
  cabecera.writeUInt32BE(alto, 4)
  cabecera[8] = 8 // bits por canal
  cabecera[9] = 6 // color type 6 = RGBA
  // 10, 11, 12 = compresión, filtro e interlazado, todos 0.

  // Cada línea va precedida por su byte de filtro; usamos 0 (sin filtro).
  const porLinea = ancho * 4
  const crudo = Buffer.alloc((porLinea + 1) * alto)
  for (let y = 0; y < alto; y++) {
    rgba.copy(crudo, y * (porLinea + 1) + 1, y * porLinea, (y + 1) * porLinea)
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloque('IHDR', cabecera),
    bloque('IDAT', deflateSync(crudo, { level: 9 })),
    bloque('IEND', Buffer.alloc(0)),
  ])
}

/* --------------------------------------------------------------------------
 *                                 Dibujo
 * ------------------------------------------------------------------------ */

/** brand-600 → fuchsia-500, el mismo degradado que los botones de la app. */
const INICIO = [124, 58, 237]
const FIN = [217, 70, 239]

/** Muestras por eje dentro de cada píxel. 4×4 basta para que no queden dientes. */
const SUPERMUESTREO = 4

const mezclar = (a, b, t) => a + (b - a) * t

/** ¿Está (x, y) dentro de un rectángulo redondeado centrado en el origen? */
function dentroDeRectangulo(x, y, mitad, radio) {
  const dx = Math.abs(x) - (mitad - radio)
  const dy = Math.abs(y) - (mitad - radio)
  if (dx <= 0 || dy <= 0) return Math.abs(x) <= mitad && Math.abs(y) <= mitad
  return dx * dx + dy * dy <= radio * radio
}

/**
 * ¿Está (x, y) dentro de la estrella de cuatro puntas?
 *
 * Es una astroide: |x|^p + |y|^p <= r^p con p < 1. Cuanto menor la potencia,
 * más afiladas las puntas. 0.55 da el mismo aspecto que el «✦» de la interfaz.
 */
function dentroDeEstrella(x, y, radio) {
  const p = 0.55
  return Math.pow(Math.abs(x) / radio, p) + Math.pow(Math.abs(y) / radio, p) <= 1
}

/**
 * Dibuja un icono.
 *
 * @param lado      píxeles de ancho y alto
 * @param sangrado  `true` para ocupar todo el lienzo (iconos «maskable»:
 *                  Android los recorta con la forma del sistema y las esquinas
 *                  redondeadas propias quedarían recortadas dos veces)
 * @param escalaEstrella  radio de la estrella respecto a la mitad del lado
 */
function dibujar(lado, { sangrado, escalaEstrella }) {
  const rgba = Buffer.alloc(lado * lado * 4)
  const mitad = lado / 2
  const radioEsquina = sangrado ? 0 : lado * 0.22
  const radioEstrella = mitad * escalaEstrella
  const muestras = SUPERMUESTREO * SUPERMUESTREO

  for (let py = 0; py < lado; py++) {
    for (let px = 0; px < lado; px++) {
      let cobertura = 0
      let estrella = 0

      for (let sy = 0; sy < SUPERMUESTREO; sy++) {
        for (let sx = 0; sx < SUPERMUESTREO; sx++) {
          const x = px + (sx + 0.5) / SUPERMUESTREO - mitad
          const y = py + (sy + 0.5) / SUPERMUESTREO - mitad
          if (sangrado || dentroDeRectangulo(x, y, mitad, radioEsquina)) cobertura++
          if (dentroDeEstrella(x, y, radioEstrella)) estrella++
        }
      }

      const alfa = cobertura / muestras
      const proporcionEstrella = estrella / muestras
      const indice = (py * lado + px) * 4

      if (alfa === 0) continue

      // Degradado en diagonal: 0 arriba a la izquierda, 1 abajo a la derecha.
      const t = (px / lado + py / lado) / 2
      for (let canal = 0; canal < 3; canal++) {
        const fondo = mezclar(INICIO[canal], FIN[canal], t)
        rgba[indice + canal] = Math.round(mezclar(fondo, 255, proporcionEstrella))
      }
      rgba[indice + 3] = Math.round(alfa * 255)
    }
  }

  return codificarPng(lado, lado, rgba)
}

/* --------------------------------------------------------------------------
 *                                Generación
 * ------------------------------------------------------------------------ */

const ICONOS = [
  // `purpose: any`: se muestran tal cual, con sus esquinas redondeadas.
  { archivo: 'icon-192.png', lado: 192, sangrado: false, escalaEstrella: 0.52 },
  { archivo: 'icon-512.png', lado: 512, sangrado: false, escalaEstrella: 0.52 },
  // `purpose: maskable`: Android recorta hasta un 20% del borde, así que la
  // estrella va más pequeña para caber en la «zona segura».
  { archivo: 'icon-maskable-512.png', lado: 512, sangrado: true, escalaEstrella: 0.38 },
  // iOS ignora el manifiesto y usa este; tampoco admite bien la transparencia.
  { archivo: 'apple-touch-icon.png', lado: 180, sangrado: true, escalaEstrella: 0.5 },
]

mkdirSync(DESTINO, { recursive: true })

for (const { archivo, lado, sangrado, escalaEstrella } of ICONOS) {
  const png = dibujar(lado, { sangrado, escalaEstrella })
  writeFileSync(path.join(DESTINO, archivo), png)
  console.log(`${archivo.padEnd(26)} ${lado}×${lado}  ${(png.length / 1024).toFixed(1)} kB`)
}
