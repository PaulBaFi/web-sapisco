# Integración continua

El workflow `.github/workflows/ci.yml` se ejecuta en pull requests y en cada
push a `main`. Conserva el despliegue existente de Vercel: este workflow no
publica aplicaciones, imágenes Docker ni modifica configuraciones de Vercel.

## Qué verifica

- Instala las dependencias de Astro con `npm ci --include=optional`.
- Ejecuta `npm run check` y `npm run build` en la raíz.
- Instala las dependencias de `services/tickets` y `services/reports` con
  `npm ci --include=optional`.
- Ejecuta `check` y `build` de ambos servicios.
- Construye localmente las imágenes Docker de tickets y reportes.
- Usa Node.js `22.19.0`, compatible con los engines declarados por el
  proyecto y los servicios.

El job web proporciona URLs y claves ficticias con el dominio reservado
`.invalid`. Son placeholders para permitir el build cuando se leen variables
de entorno; no son credenciales y el workflow no intenta conectarse a
Supabase ni a las APIs. Los servicios tampoco se ejecutan contra producción.

## Qué no verifica

- No ejecuta pruebas de integración contra Supabase, Vercel, APIs públicas o
  cualquier entorno de producción.
- No inicia contenedores ni comprueba endpoints, migraciones, RLS o permisos
  con datos reales.
- No publica imágenes Docker ni realiza CD. El despliegue Git existente de
  Vercel permanece separado.
- No sustituye las comprobaciones funcionales, visuales y de seguridad que
  requieren un entorno configurado.

El workflow solicita únicamente `contents: read` y no requiere secretos de
GitHub.
