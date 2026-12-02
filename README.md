# Mis Ofertas Laborales

Panel personal de búsqueda de empleo. Lee tus correos de Gmail, saca de ahí las
ofertas y las respuestas de las empresas, y te deja postular eligiendo qué CV
mandar y responder a los reclutadores con la ayuda de IA (vía OpenRouter).

- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS
- **Backend:** Vercel Functions + Upstash Redis (Vercel Marketplace) + Vercel Cron
- **IA:** cualquier modelo de [OpenRouter](https://openrouter.ai) (por defecto `google/gemini-3.5-flash-lite`)

## Qué hace

1. **Sincroniza Gmail** — busca correos de LinkedIn, Computrabajo, Bumeran e
   Indeed, más cualquier correo con asunto de proceso de selección.
2. **Extrae las ofertas con IA** — de cada correo de alerta saca puesto,
   empresa, ubicación y URL. Se usa el LLM en vez de expresiones regulares
   porque los portales cambian su maquetado constantemente.
3. **Separa las respuestas de empresas** — los correos de RRHH van a su propia
   pestaña, marcando cuáles te hacen preguntas.
4. **Preparas cada postulación** — la app lee la descripción de la oferta (o la
   pegas), la IA **adapta tu CV** a ella sin inventar nada y lo editas en la
   propia app; también **responde las preguntas** del formulario de postulación
   para que las revises y las copies.
5. **Postulas tú** — por correo, con el CV adaptado en PDF y un borrador que
   revisas antes de enviar, o descargando el PDF para subirlo al portal.
6. **Respondes en el mismo hilo** — la respuesta le llega al reclutador
   enhebrada en su conversación original.

Nada sale por correo sin que tú lo leas y le des a enviar.

**Para recibir las ofertas**, crea alertas de empleo con tu Gmail en LinkedIn
(Empleos → Alertas), Computrabajo (Alertas de empleo) y Bumeran (Avisos por
correo) con los puestos y ciudades que te interesan.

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

### 2. Clave de OpenRouter

Crea una API key en [OpenRouter](https://openrouter.ai/settings/keys). Por
defecto se usa **`openrouter/free`**, que elige en cada llamada un modelo
gratuito: no necesitas saldo. Dos condiciones de los modelos gratis:

- **Actívalos** en [Settings → Privacy](https://openrouter.ai/settings/privacy)
  (permitir los proveedores gratuitos). Sin eso, OpenRouter responde 404. Ten en
  cuenta que esos proveedores pueden registrar lo que se les envía: tu CV y el
  texto de los correos.
- **~50 peticiones al día.** Una sincronización gasta una por correo de alerta
  (máximo `SYNC_MAX_CORREOS`, 15 por defecto) y cada «Adaptar CV», «Responder
  preguntas» o borrador de correo, una más.

Para fijar un modelo concreto, pon `OPENROUTER_MODEL` (p. ej.
`nvidia/nemotron-3.5-lightning:free`).

### 3. Variables de entorno

```bash
cp .env.example .env
```

Rellena `APP_CLAVE`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET` y
`OPENROUTER_API_KEY`, y luego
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

Edita `assets/perfil.json` con tus datos **reales**: la IA redacta las
respuestas solo con lo que ponga ahí, y así no se inventa experiencia que no
tienes.

Deja tus dos currículums en `assets/cv/`:

| Archivo                                        | Perfil    | Para qué                                               |
| ---------------------------------------------- | --------- | ------------------------------------------------------ |
| `CV-Anderson-Benites-Yupanqui-FH.pdf`          | `tech`    | Formato Harvard — empresas de tecnología               |
| `CV_Benites_Yupanqui_Anderson_Santiago-FN.pdf` | `general` | Formato normal — empresas que piden otra documentación |

Los nombres se declaran en `server/cv.ts` (`PERFILES`) y son también el
nombre del adjunto que recibe el reclutador. Si renombras un archivo, actualiza
esa constante.

Además, **`assets/cv-base.json`** es tu CV en datos: de él parte la IA para
adaptar el CV a cada oferta, y con él se genera el PDF. Si cambias tu CV,
actualiza también este archivo (plantilla en `assets/cv-base.ejemplo.json`).
Al adaptar, el servidor descarta todo lo que no esté en él: puestos, empresas,
fechas o tecnologías nuevas y cualquier cifra que no aparezca en el original.

Están fuera de `public/` a propósito: así no quedan publicados en una URL que
cualquiera pueda abrir. Solo las funciones los leen, para adjuntarlos.

> **El repositorio tiene que ser privado.** Los CVs y `perfil.json` se versionan
> porque el despliegue desde Git los necesita, y contienen tu teléfono, tu
> correo y tu pretensión salarial. Si necesitas que el repo sea público, mira
> las instrucciones en `.gitignore`.

### 5. Arrancar en local

```bash
npm install
npm i -g vercel
vercel link        # una vez: enlaza la carpeta con tu proyecto de Vercel
vercel env pull .env   # opcional: trae las variables (incluida la de Redis)
vercel dev
```

Abre **http://localhost:3000**. `vercel dev` levanta Vite y las funciones de
`api/` juntos; con `npm run dev` a secas la web carga pero `/api/*` no existe.

## Extensión de Chrome (postular en el portal)

Computrabajo, Bumeran y LinkedIn no tienen API para postular. Para las ofertas
que no dejan correo, la carpeta `extension/` trae un asistente que trabaja
**dentro de tu sesión** del portal: no guarda tu contraseña ni pulsa enviar
por ti.

**Instalación (una vez):**

1. En Chrome abre `chrome://extensions` y activa **Modo de desarrollador**.
2. **Cargar descomprimida** → elige la carpeta `extension/` del proyecto.
3. Pulsa el icono de la extensión, pon la URL de tu app y tu clave de acceso
   (la misma de la app) y **Guardar y probar**.

**Uso:**

1. En la app, prepara la oferta: CV adaptado (paso 2) y las preguntas del
   formulario (paso 3).
2. Abre la oferta en el portal con tu sesión iniciada y pulsa **✦ Mis Ofertas**
   (abajo a la derecha). Reconoce la oferta por el título y la empresa; si
   duda, la eliges de la lista.
3. **Rellenar todo** escribe tus respuestas en los campos cuya pregunta
   coincide. Si alguno no se reconoce, haz clic en el campo y usa **Pegar en el
   campo elegido**.
4. **Adjuntar CV adaptado** pone el PDF en el campo de subir archivo (ábrelo
   antes si el portal lo esconde tras un botón).
5. Revisa y pulsa tú **Postularme** en el portal. Luego **✓ Ya postulé** la
   marca como postulada en la app.

Si la descripción de la oferta deja un correo («envía tu CV a…»), la app lo
detecta y en el paso 4 te propone enviarlo por correo directamente.

## Scripts

| Comando                                  | Descripción                                 |
| ---------------------------------------- | ------------------------------------------- |
| `vercel dev`                             | Web + funciones en local (puerto 3000)      |
| `npm run dev`                            | Solo el frontend (puerto 5173, sin `/api`)  |
| `npm run build`                          | Type-check + build de producción            |
| `npm run lint`                           | ESLint                                      |
| `npm run type-check`                     | `tsc -b` sobre app, node y funciones        |
| `node scripts/obtener-refresh-token.mjs` | Genera el `GMAIL_REFRESH_TOKEN`             |

## Endpoints

| Método   | Ruta                     | Qué hace                                           |
| --------- | ------------------------ | --------------------------------------------------- |
| `GET`   | `/api/health`          | Estado y qué variables de entorno están puestas   |
| `POST`  | `/api/sync`            | Sincroniza con Gmail ahora mismo                    |
| `GET`   | `/api/ofertas`         | Lista las ofertas detectadas                        |
| `PATCH` | `/api/ofertas/:id`     | Cambia estado, CV enviado o correo de contacto      |
| `GET`   | `/api/actualizaciones` | Correos de empresas sobre tus postulaciones         |
| `GET`   | `/api/cv`              | Qué CVs hay subidos y cuánto pesan                |
| `POST`  | `/api/borrador`        | Redacta con IA una postulación o una respuesta     |
| `GET`   | `/api/preparacion/:id` | Preparación de una oferta (`?formato=pdf`: CV en PDF) |
| `PUT`   | `/api/preparacion/:id` | Guarda descripción, CV adaptado y respuestas editados |
| `POST`  | `/api/preparacion/:id` | `accion`: `descripcion`, `cv` o `respuestas` (IA)     |
| `POST`  | `/api/postular`        | Envía la postulación con el CV adjunto            |
| `POST`  | `/api/responder`       | Responde al reclutador en su mismo hilo             |

Además, Vercel Cron llama a `GET /api/cron/sync` según `vercel.json` → `crons`
(por defecto una vez al día, a las 8:00 de Lima). En el plan **Hobby** de Vercel
los cron solo pueden ejecutarse una vez al día; con **Pro** puedes poner, por
ejemplo, `0 */3 * * *` (cada 3 horas). Siempre puedes sincronizar a mano con el
botón de la web.

## Estructura

```
api/            Rutas de Vercel (una por endpoint; solo delegan en server/)
server/         Lógica del backend: Gmail, IA, Redis, auth, parsers
server/rutas/   Un handler por endpoint
shared/         Tipos compartidos entre frontend y backend
src/            Frontend React
assets/         CVs y perfil (se incluyen en las funciones, no son públicos)
vercel.json     Build, cron, cabeceras, archivos incluidos y fallback del SPA
```

## Despliegue en Vercel

1. Sube el repositorio a GitHub (**privado**) e impórtalo en
   [vercel.com/new](https://vercel.com/new). Vercel detecta Vite y lee
   `vercel.json` solo.
2. **Base de datos:** en tu proyecto, _Storage → Create Database → Upstash
   (Redis)_ y conéctala al proyecto. Eso crea `KV_REST_API_URL` y
   `KV_REST_API_TOKEN` automáticamente.
3. **Variables de entorno** (_Settings → Environment Variables_):
   `APP_CLAVE`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`,
   `GMAIL_REFRESH_TOKEN`, `OPENROUTER_API_KEY`, `CRON_SECRET` y, si quieres,
   `OPENROUTER_MODEL`, `GMAIL_QUERY` y `SYNC_MAX_CORREOS`.
4. Despliega (o vuelve a desplegar si añadiste las variables después).
5. Comprueba `GET /api/health` (con la cabecera `x-clave-acceso`): todas las
   variables deben salir en `true`.

Desde la terminal también vale: `vercel` (preview) y `vercel --prod`.

## Detalles de diseño

- **Almacenamiento:** Upstash Redis, una colección por clave JSON. A esta
  escala (una sola persona) evita el problema N+1 al listar. La contrapartida
  asumida es que dos escrituras simultáneas podrían pisarse.
- **Deduplicación:** por hash de la URL de la oferta, quitando los parámetros de
  seguimiento que cambian en cada correo. Sin URL, se usa empresa + puesto.
- **Coste de IA:** una llamada por correo de alerta. `SYNC_MAX_CORREOS`
  (15 por defecto) limita cuántos se procesan por sincronización.
- **Parseo con LLM:** si un correo no se puede parsear, se registra en los logs
  y la sincronización continúa con el resto.
