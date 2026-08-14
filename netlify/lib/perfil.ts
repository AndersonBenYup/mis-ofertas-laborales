/**
 * Perfil del candidato: los datos reales que se le dan a Gemini para que
 * redacte las respuestas.
 *
 * Vive en `assets/perfil.json` para que puedas editarlo sin tocar código. Es
 * importante que sea fiel: el modelo redacta *solo* con lo que hay aquí, y así
 * no se inventa experiencia que no tienes.
 */

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import type { PerfilCandidato } from '../../shared/types'

const RUTA_PERFIL = 'assets/perfil.json'

const PERFIL_VACIO: PerfilCandidato = {
  nombre: '',
  titular: '',
  anosExperiencia: 0,
  tecnologias: [],
  ubicacion: '',
  disponibilidad: '',
}

/**
 * Lee el perfil del candidato.
 *
 * @throws Error si el archivo no existe o no tiene al menos nombre y titular.
 */
export async function leerPerfil(): Promise<PerfilCandidato> {
  let crudo: string
  try {
    crudo = await readFile(path.join(process.cwd(), RUTA_PERFIL), 'utf8')
  } catch {
    throw new Error(
      `Falta ${RUTA_PERFIL}. Copia assets/perfil.ejemplo.json a assets/perfil.json y rellénalo con tus datos reales.`,
    )
  }

  let datos: Partial<PerfilCandidato>
  try {
    datos = JSON.parse(crudo) as Partial<PerfilCandidato>
  } catch {
    throw new Error(`${RUTA_PERFIL} no es JSON válido.`)
  }

  const perfil: PerfilCandidato = { ...PERFIL_VACIO, ...datos }

  if (!perfil.nombre.trim() || !perfil.titular.trim()) {
    throw new Error(`${RUTA_PERFIL} necesita al menos "nombre" y "titular".`)
  }

  return perfil
}

/** Formatea el perfil como texto plano para incrustarlo en un prompt. */
export function perfilComoTexto(perfil: PerfilCandidato): string {
  const lineas = [
    `Nombre: ${perfil.nombre}`,
    `Perfil profesional: ${perfil.titular}`,
    `Años de experiencia: ${perfil.anosExperiencia}`,
    `Tecnologías: ${perfil.tecnologias.join(', ') || '(no especificadas)'}`,
    `Ubicación: ${perfil.ubicacion}`,
    `Disponibilidad: ${perfil.disponibilidad}`,
  ]

  if (perfil.pretensionSalarial) {
    lineas.push(`Pretensión salarial: ${perfil.pretensionSalarial}`)
  }
  if (perfil.notasAdicionales) {
    lineas.push(`Notas adicionales: ${perfil.notasAdicionales}`)
  }

  return lineas.join('\n')
}
