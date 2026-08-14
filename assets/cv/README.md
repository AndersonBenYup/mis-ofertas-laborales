# CVs

Deja aquí tus dos currículums con **exactamente** estos nombres:

| Archivo          | Perfil    | Para qué                                        |
| ---------------- | --------- | ----------------------------------------------- |
| `cv-tech.pdf`    | `tech`    | Formato Harvard — empresas de tecnología        |
| `cv-general.pdf` | `general` | Empresas que piden certificados adjuntos        |

Se aceptan `.pdf`, `.docx` y `.doc` (se busca en ese orden). Lo normal para
postular es PDF.

## Por qué están aquí y no en `public/`

Todo lo que va en `public/` se publica en internet con una URL fija: cualquiera
podría abrir `tu-app.vercel.app/cv-tech.pdf` y leer tu teléfono y tu correo, y
Google podría indexarlo. Desde `assets/` solo pueden leerlos las funciones de
`api/`, para adjuntarlos a un correo.

`vercel.json` incluye esta carpeta en el bundle de las funciones mediante
`includeFiles`.

## Comprobar que están bien puestos

```bash
curl http://localhost:3000/api/cv
```

Responde qué perfiles tienen archivo y cuánto ocupan. Si `archivo` sale `null`,
el nombre no coincide.

## Para cambiar un CV

Reemplaza el archivo y vuelve a desplegar (`git push` o `npx vercel deploy --prod`).
