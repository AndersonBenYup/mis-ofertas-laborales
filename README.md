# Mis Ofertas Laborales

Panel personal de búsqueda de empleo. Lee tus correos de Gmail, saca de ahí las
ofertas y las respuestas de las empresas, y te deja postular eligiendo qué CV
mandar y responder a los reclutadores con la ayuda de Gemini.

- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS
- **Backend:** Netlify Functions (v2) + Netlify Blobs
- **IA:** Gemini (Google AI Studio)

## Qué hace

1. **Sincroniza Gmail** — busca correos de LinkedIn, Computrabajo, Bumeran e
   Indeed, más cualquier correo con asunto de proceso de selección.
2. **Extrae las ofertas con Gemini** — de cada correo de alerta saca puesto,
   empresa, ubicación y URL. Se usa el LLM en vez de expresiones regulares
   porque los portales cambian su maquetado constantemente.
3. **Separa las respuestas de empresas** — los correos de RRHH van a su propia
   pestaña, marcando cuáles te hacen preguntas.
4. **Postulas tú** — eliges la oferta, eliges qué CV adjuntar, revisas el
   borrador que redacta Gemini y envías.
5. **Respondes en el mismo hilo** — la respuesta le llega al reclutador
   enhebrada en su conversación original.

Nada sale por correo sin que tú lo leas y le des a enviar.

## Puesta en marcha

### 1. Permisos de Google

Ve a [Google Cloud Console](https://console.cloud.google.com/) y:

1. **Crea un proyecto** (o usa uno que ya tengas).
2. **Habilita la Gmail API**: _APIs y servicios → Biblioteca → Gmail API → Habilitar_.
3. **Configura la pantalla de consentimiento**: _APIs y servicios → Pantalla de
   consentimiento de OAuth_. Tipo **Externo**. Rellena nombre de la app y tu
   correo. Añade tu propia cuenta de Gmail en **Usuarios de prueba**.
4. **Añade los scopes.** Son exactamente estos dos, ni uno más:

   | Scope                                              | Para qué                                     |
   | -------------------------------------------------- | --------------------------------------------- |
   | `https://www.googleapis.com/auth/gmail.readonly` | Leer las alertas y las respuestas de empresas |
   | `https://www.googleapis.com/auth/gmail.send`     | Enviar tus postulaciones y respuestas         |

   La app no borra, no archiva y no toca etiquetas, así que no necesita
   `gmail.modify` ni `gmail.compose`.
5. **Crea las credenciales**: _Credenciales → Crear credenciales → ID de cliente
   de OAuth → Aplicación web_. En **URI de redirección autorizados** añade
   exactamente:

   ```
   http://localhost:53682/oauth2callback
   ```

   Guarda el **Client ID** y el **Client Secret**.

> **Importante — el token caduca a los 7 días en modo prueba.** Mientras la
> pantalla de consentimiento esté en estado _Testing_, Google invalida el
> refresh token cada 7 días y tendrás que volver a generarlo. Para evitarlo,
> pulsa **Publicar aplicación** en la pantalla de consentimiento. Como usa
> scopes restringidos y no está verificada, Google mostrará un aviso de "app no
> verificada": entra en _Configuración avanzada → Ir a (tu app)_. Para uso
> personal con tu propia cuenta es suficiente; la verificación completa solo
> hace falta si la vas a abrir a otras personas.

### 2. Clave de Gemini

Saca una API key en [Google AI Studio](https://aistudio.google.com/apikey).

### 3. Variables de entorno

```bash
cp .env.example .env
```

Rellena `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET` y `GEMINI_API_KEY`, y luego
genera el refresh token:

```bash
node scripts/obtener-refresh-token.mjs
```

Se abre el navegador, aceptas los permisos, y el script te imprime el
`GMAIL_REFRESH_TOKEN` para pegarlo en el `.env`.

### 4. Tus CVs y tu perfil

```bash
cp assets/perfil.ejemplo.json assets/perfil.json
```

Edita `assets/perfil.json` con tus datos **reales**: Gemini redacta las
respuestas solo con lo que ponga ahí, y así no se inventa experiencia que no
tienes.

Deja tus dos currículums en `assets/cv/`:

| Archivo                                        | Perfil    | Para qué                                               |
| ---------------------------------------------- | --------- | ------------------------------------------------------ |
| `CV-Benites-Yupanqui-Anderson-Santiago-FH.pdf` | `tech`    | Formato Harvard — empresas de tecnología               |
| `CV_Benites_Yupanqui_Anderson_Santiago-FN.pdf` | `general` | Formato normal — empresas que piden otra documentación |

Los nombres se declaran en `netlify/lib/cv.ts` (`PERFILES`) y son también el
nombre del adjunto que recibe el reclutador. Si renombras un archivo, actualiza
esa constante.

Están fuera de `public/` a propósito: así no quedan publicados en una URL que
cualquiera pueda abrir. Solo las funciones los leen, para adjuntarlos.

> **El repositorio tiene que ser privado.** Los CVs y `perfil.json` se versionan
> porque el despliegue desde Git los necesita, y contienen tu teléfono, tu
> correo y tu pretensión salarial. Si necesitas que el repo sea público, mira
> las instrucciones en `.gitignore`.

### 5. Arrancar en local

```bash
npm install
npm i -g netlify-cli
netlify dev
```

Abre **http://localhost:8888** — no el 5173. `netlify dev` levanta Vite y las
funciones juntos; con `npm run dev` a secas la web carga pero `/api/*` no
existe.

## Scripts

| Comando                                    | Descripción                                |
| ------------------------------------------ | ------------------------------------------- |
| `netlify dev`                            | Web + funciones en local (puerto 8888)      |
| `npm run dev`                            | Solo el frontend (puerto 5173, sin`/api`) |
| `npm run build`                          | Type-check + build de producción           |
| `npm run lint`                           | ESLint                                      |
| `npm run type-check`                     | `tsc -b` sobre app, node y funciones      |
| `node scripts/obtener-refresh-token.mjs` | Genera el`GMAIL_REFRESH_TOKEN`            |

## Endpoints

| Método   | Ruta                     | Qué hace                                           |
| --------- | ------------------------ | --------------------------------------------------- |
| `GET`   | `/api/health`          | Estado y qué variables de entorno están puestas   |
| `POST`  | `/api/sync`            | Sincroniza con Gmail ahora mismo                    |
| `GET`   | `/api/ofertas`         | Lista las ofertas detectadas                        |
| `PATCH` | `/api/ofertas/:id`     | Cambia estado, CV enviado o correo de contacto      |
| `GET`   | `/api/actualizaciones` | Correos de empresas sobre tus postulaciones         |
| `GET`   | `/api/cv`              | Qué CVs hay subidos y cuánto pesan                |
| `POST`  | `/api/borrador`        | Redacta con Gemini una postulación o una respuesta |
| `POST`  | `/api/postular`        | Envía la postulación con el CV adjunto            |
| `POST`  | `/api/responder`       | Responde al reclutador en su mismo hilo             |

Además, `netlify/functions/sync-programado.mts` corre cada 3 horas por su
cuenta. Para cambiar la frecuencia, edita el `schedule` de ese archivo.

## Despliegue

Conecta el repositorio en [netlify.com](https://netlify.com). Netlify detecta
`netlify.toml` solo. **Antes del primer deploy**, añade las variables de entorno
en _Site configuration → Environment variables_ (las mismas cuatro del `.env`).

## Detalles de diseño

- **Almacenamiento:** Netlify Blobs, una colección por archivo JSON. A esta
  escala (una sola persona) evita el problema N+1 al listar. La contrapartida
  asumida es que dos escrituras simultáneas podrían pisarse.
- **Deduplicación:** por hash de la URL de la oferta, quitando los parámetros de
  seguimiento que cambian en cada correo. Sin URL, se usa empresa + puesto.
- **Coste de Gemini:** una llamada por correo de alerta. `SYNC_MAX_CORREOS`
  (25 por defecto) limita cuántos se procesan por sincronización.
- **Parseo con LLM:** si un correo no se puede parsear, se registra en los logs
  y la sincronización continúa con el resto.
