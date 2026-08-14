#!/usr/bin/env node
/**
 * Obtiene el GMAIL_REFRESH_TOKEN para la app.
 *
 * Uso:
 *   node scripts/obtener-refresh-token.mjs
 *
 * Necesita GMAIL_CLIENT_ID y GMAIL_CLIENT_SECRET en el entorno o en un .env
 * en la raíz del proyecto. Levanta un servidor en http://localhost:53682,
 * te abre el consentimiento de Google y te imprime el refresh token.
 *
 * En Google Cloud, el cliente OAuth debe tener exactamente esta URI de
 * redirección autorizada:  http://localhost:53682/oauth2callback
 */

import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'

const PUERTO = 53682
const REDIRECT_URI = `http://localhost:${PUERTO}/oauth2callback`

/** Permisos mínimos: leer el correo y enviar correo. Nada más. */
const SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
]

/** Carga un .env sencillo (CLAVE=valor) si existe. */
async function cargarEnv() {
  try {
    const contenido = await readFile(new URL('../.env', import.meta.url), 'utf8')
    for (const linea of contenido.split('\n')) {
      const limpia = linea.trim()
      if (!limpia || limpia.startsWith('#')) continue
      const separador = limpia.indexOf('=')
      if (separador === -1) continue
      const clave = limpia.slice(0, separador).trim()
      const valor = limpia.slice(separador + 1).trim().replace(/^["']|["']$/g, '')
      if (!process.env[clave]) process.env[clave] = valor
    }
  } catch {
    // Sin .env: se usarán las variables del entorno.
  }
}

function abrirNavegador(url) {
  const comandos = {
    win32: ['cmd', ['/c', 'start', '', url]],
    darwin: ['open', [url]],
    linux: ['xdg-open', [url]],
  }
  const elegido = comandos[process.platform] ?? comandos.linux
  try {
    spawn(elegido[0], elegido[1], { detached: true, stdio: 'ignore' }).unref()
  } catch {
    // Si no se puede abrir solo, el usuario copia la URL a mano.
  }
}

async function main() {
  await cargarEnv()

  const clientId = process.env.GMAIL_CLIENT_ID
  const clientSecret = process.env.GMAIL_CLIENT_SECRET

  if (!clientId || !clientSecret) {
    console.error(
      '\nFaltan GMAIL_CLIENT_ID y/o GMAIL_CLIENT_SECRET.\n' +
        'Ponlos en un archivo .env en la raíz del proyecto:\n\n' +
        '  GMAIL_CLIENT_ID=xxx.apps.googleusercontent.com\n' +
        '  GMAIL_CLIENT_SECRET=xxx\n',
    )
    process.exit(1)
  }

  const urlConsentimiento =
    'https://accounts.google.com/o/oauth2/v2/auth?' +
    new URLSearchParams({
      client_id: clientId,
      redirect_uri: REDIRECT_URI,
      response_type: 'code',
      scope: SCOPES.join(' '),
      // `offline` + `consent` fuerzan a Google a devolver un refresh token
      // incluso si ya habías autorizado la app antes.
      access_type: 'offline',
      prompt: 'consent',
    }).toString()

  const codigo = await new Promise((resolver, rechazar) => {
    const servidor = createServer((req, res) => {
      const url = new URL(req.url, `http://localhost:${PUERTO}`)
      if (url.pathname !== '/oauth2callback') {
        res.writeHead(404).end()
        return
      }

      const error = url.searchParams.get('error')
      const code = url.searchParams.get('code')

      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end(
        `<html><body style="font-family:system-ui;padding:3rem;text-align:center">
           <h1>${error ? 'Autorización cancelada' : 'Listo'}</h1>
           <p>${error ? error : 'Ya puedes cerrar esta pestaña y volver a la terminal.'}</p>
         </body></html>`,
      )

      servidor.close()
      if (error) rechazar(new Error(`Google devolvió: ${error}`))
      else if (code) resolver(code)
      else rechazar(new Error('Google no devolvió ningún código'))
    })

    servidor.listen(PUERTO, () => {
      console.log('\nAbriendo el consentimiento de Google en el navegador…')
      console.log(`Si no se abre solo, pega esta URL:\n\n${urlConsentimiento}\n`)
      abrirNavegador(urlConsentimiento)
    })

    servidor.on('error', rechazar)
  })

  console.log('Código recibido. Canjeándolo por el refresh token…')

  const respuesta = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: codigo,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: REDIRECT_URI,
      grant_type: 'authorization_code',
    }).toString(),
  })

  const datos = await respuesta.json()

  if (!respuesta.ok || !datos.refresh_token) {
    console.error('\nNo se pudo obtener el refresh token:')
    console.error(JSON.stringify(datos, null, 2))
    process.exit(1)
  }

  console.log('\n────────────────────────────────────────────────────')
  console.log('Añade esta línea a tu .env y a las variables de Netlify:\n')
  console.log(`GMAIL_REFRESH_TOKEN=${datos.refresh_token}`)
  console.log('────────────────────────────────────────────────────\n')
}

main().catch((error) => {
  console.error('\nError:', error.message)
  process.exit(1)
})
