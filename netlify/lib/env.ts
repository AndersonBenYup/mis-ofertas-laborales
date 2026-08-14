/** Lectura de variables de entorno con errores claros cuando falta alguna. */

export function requerido(nombre: string): string {
  const valor = process.env[nombre]
  if (!valor || valor.trim().length === 0) {
    throw new Error(
      `Falta la variable de entorno ${nombre}. Configúrala en Netlify → Site settings → Environment variables (o en tu .env para netlify dev).`,
    )
  }
  return valor.trim()
}

export function opcional(nombre: string): string | undefined {
  const valor = process.env[nombre]
  return valor && valor.trim().length > 0 ? valor.trim() : undefined
}
