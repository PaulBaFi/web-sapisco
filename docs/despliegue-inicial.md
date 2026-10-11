# Despliegue inicial en Vercel

Esta guía prepara dos proyectos independientes usando el mismo repositorio:

1. `web-sapisco`: Astro estático desde la raíz.
2. `tickets-service`: API mínima mediante el Container Runtime de Vercel.

No se ha iniciado sesión, conectado GitHub ni realizado ningún despliegue en
esta etapa. La API solo expone `GET /health`.

## Documentación oficial consultada

- [Astro on Vercel](https://vercel.com/docs/frameworks/frontend/astro): Astro
  estático se despliega sin configuración adicional.
- [Container Runtime](https://vercel.com/docs/functions/runtimes/container):
  Vercel detecta `Dockerfile.vercel`, construye una imagen OCI y la ejecuta
  como Vercel Function. Esto no es equivalente a desplegar `compose.yaml` ni
  a desplegar Express como una Function convencional.
- [Docker deployments](https://vercel.com/kb/guide/does-vercel-support-docker-deployments):
  describe el flujo con Vercel Container Registry.
- [Container Registry limits](https://vercel.com/docs/container-registry/limits-and-pricing):
  límite de 2 GB por capa comprimida y 15 GB por imagen; en Hobby, 10
  repositorios por proyecto, 50 imágenes por repositorio y 1.000 tags.
- [Vercel limits](https://vercel.com/docs/limits) y
  [precios](https://vercel.com/pricing): Hobby es gratuito para uso personal/no
  comercial; sus límites incluyen 1 millón de invocaciones y 4 horas de CPU
  activa mensuales para Functions. Pro cuesta 20 USD/mes más uso adicional.

El plan real, los límites consumidos y las condiciones de la cuenta deben
confirmarse en el panel de Vercel. No se puede comprobar sin autenticación.
El Container Runtime es beta y está indicado por Vercel como disponible en
todos los planes, sujeto a los límites de Functions.

## 1. Crear y conectar el repositorio GitHub

Estos comandos se ejecutan manualmente cuando decidas publicar. No se han
ejecutado aquí y no se ha creado ningún commit:

```powershell
cd C:\ruta\a\web-sapisco
git status
git add .
git commit -m "Preparar despliegue inicial"
git branch -M main
git remote add origin https://github.com/<usuario>/<repositorio>.git
git push -u origin main
```

Antes de `git add .`, revisa que no existan `.env`, credenciales, tokens,
`node_modules`, `dist` ni `.astro`. El `.gitignore` ya excluye dependencias,
archivos generados, cachés y secretos.

## 2. Publicar Astro

1. Entra en [Vercel New Project](https://vercel.com/new) e inicia sesión.
2. Importa el repositorio GitHub y crea el proyecto `web-sapisco`.
3. Usa **Root Directory** `./`.
4. Selecciona Astro si no se detecta automáticamente.
5. Usa `npm install` y `npm run build`; la salida esperada es `dist`.
6. No añadas variables de entorno: esta página aún no las necesita.
7. Pulsa **Deploy** cuando quieras realizar el primer despliegue.

Para la etapa inicial anterior Astro era estático y no necesitaba adaptador.
Para la etapa actual de autenticación, el proyecto usa SSR con
`@astrojs/vercel` y `output: 'server'`.

### Variables para SSR y Supabase

En local, crea `.env.local` en la raíz copiando `.env.example` y completa:

```text
PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
PUBLIC_SUPABASE_PUBLISHABLE_KEY=<clave-publica-del-proyecto>
```

Estas son variables públicas de Supabase. No uses `service_role`, claves
secretas ni tokens. `.env.local` está excluido por Git.

En el proyecto Vercel de Astro, añade las mismas dos variables en **Settings →
Environment Variables** para `Preview` y `Production`. Después de guardarlas,
crea un nuevo despliegue. El adapter de Vercel ejecuta las páginas SSR como
Functions; no uses `astro preview` como servidor de producción.

Añade también `TICKETS_API_URL`: localmente vale
`http://127.0.0.1:3001`; en Vercel debe ser el dominio HTTPS público del
proyecto separado `tickets-service`. El proyecto de la API necesita además
`SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY`. El orden completo de la API está
en `docs/tickets-inicial.md`.

Para probar localmente el SSR:

```powershell
npm install
npm run dev
```

Prueba `/login`, `/dashboard` y los formularios POST de login/cierre de
sesión en `http://localhost:4321`. La aplicación consulta el perfil activo
desde `public.usuarios`; no confía en metadatos editables de Auth.

## 3. Publicar la API con Docker

Para mantener el servicio independiente, crea un segundo proyecto desde el
mismo repositorio:

1. Crea el proyecto `tickets-service`.
2. Configura **Root Directory** como `services/tickets`.
3. Mantén `Dockerfile.vercel` como entrypoint detectado. Si Vercel solicita
   runtime, selecciona **Container**.
4. No configures secretos ni volúmenes.
5. Pulsa **Deploy** manualmente.

La imagen usa Node `22.19.0-bookworm-slim`, escucha en el puerto 80 esperado
por Vercel y ejecuta con el usuario sin privilegios `node`. El `Dockerfile`
local y `compose.yaml` no se modifican: local sigue usando el puerto 3001.

Comprueba la API pública con:

```powershell
Invoke-RestMethod https://<dominio-api>.vercel.app/health
```

Resultado esperado:

```json
{"status":"ok","service":"tickets"}
```

## 4. Comprobar los despliegues

```powershell
Invoke-WebRequest https://<dominio-astro>.vercel.app/ -UseBasicParsing
Invoke-RestMethod https://<dominio-api>.vercel.app/health
```

Revisa también los logs de build y runtime en cada proyecto. En Hobby, los
logs de runtime tienen retención limitada y el Container Runtime puede
escalar a cero, por lo que la primera petición puede tener arranque en frío.

## Estado y siguiente paso manual

Preparado: `Dockerfile.vercel`, la configuración local conservada y esta guía.

No realizado: conexión con GitHub, inicio de sesión, creación de proyectos,
despliegue público ni comprobación de los límites específicos de la cuenta.

Siguiente paso manual: crear el repositorio remoto, hacer el primer commit y
push, confirmar en Vercel el plan disponible y crear los dos proyectos.
