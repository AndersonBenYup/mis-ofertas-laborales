# CVs

Aquí viven los dos currículums. Los nombres están declarados en
`netlify/lib/cv.ts` (constante `PERFILES`), y el archivo debe llamarse
**exactamente** así:

| Archivo                                        | Perfil    | Para qué                                          |
| ---------------------------------------------- | --------- | ------------------------------------------------- |
| `CV-Benites-Yupanqui-Anderson-Santiago-FH.pdf` | `tech`    | Formato Harvard — empresas de tecnología          |
| `CV_Benites_Yupanqui_Anderson_Santiago-FN.pdf` | `general` | Formato normal — empresas que piden otra documentación |

El nombre del archivo es también el nombre con el que le llega el adjunto al
reclutador, por eso lleva el nombre completo. `FH` = formato Harvard,
`FN` = formato normal.

Se aceptan `.pdf`, `.docx` y `.doc` (se busca en ese orden). Lo normal para
postular es PDF.

Ojo con las mayúsculas y los guiones: Netlify despliega sobre Linux, donde
`CV-` y `cv-` son nombres distintos. En Windows parece funcionar y luego falla
en producción.

## Por qué están aquí y no en `public/`

Todo lo que va en `public/` se publica en internet con una URL fija: cualquiera
podría abrir `tu-sitio.netlify.app/CV-....pdf` y leer tu teléfono y tu correo, y
Google podría indexarlo. Desde `assets/` solo pueden leerlos las funciones de
`/api`, para adjuntarlos a un correo.

`netlify.toml` mete esta carpeta en el bundle de las funciones que la necesitan
(`cv`, `postular` y `responder`) mediante `included_files`.

## Comprobar que están bien puestos

```bash
curl http://localhost:8888/api/cv
```

Responde qué perfiles tienen archivo y cuánto ocupan. Si `archivo` sale `null`,
el nombre no coincide con el declarado en `netlify/lib/cv.ts`.

## Para cambiar un CV

Si conservas el nombre, basta con reemplazar el archivo y volver a desplegar
(`git push`). Si el nombre cambia, actualiza también `nombreBase` en
`netlify/lib/cv.ts` y la tabla de arriba.
