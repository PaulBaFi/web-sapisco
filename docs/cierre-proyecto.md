# Cierre del proyecto académico

## Estado general

El prototipo académico queda cerrado sin añadir módulos nuevos. Esta guía
distingue lo implementado, lo comprobado y lo que permanece pendiente.

## Arquitectura implementada

- **Web:** Astro 7 con SSR mediante `@astrojs/vercel 11.0.12`, React solo para
  interacciones justificadas y Tailwind CSS 4. Se despliega desde la raíz como
  `web-sapisco`.
- **APIs:** dos servicios Express + TypeScript estrictos, separados en
  `services/tickets` y `services/reports`. Cada uno tiene Dockerfile, imagen,
  puerto y health endpoint propios.
- **Datos:** Supabase/PostgreSQL con migraciones SQL, RLS, políticas,
  funciones, triggers, secuencias e historial de tickets. `public.usuarios`
  referencia `auth.users`.
- **Laboratorio:** `compose.yaml` coordina localmente tickets y reports;
  Supabase local se ejecuta con Docker y configuración separada de
  `supabase-recovery` para restauraciones.
- **Entrega:** GitHub Actions verifica web, servicios e imágenes Docker. El CD
  Git existente de Vercel se conserva; CI no publica imágenes ni duplica CD.
- **Infraestructura:** Terraform administra los tres proyectos Vercel
  existentes mediante importación, con provider fijado y `prevent_destroy`.

## CI, Vercel y Terraform

### Implementado

`.github/workflows/ci.yml` se ejecuta en pull requests y `push` a `main`.
Instala con `npm ci --include=optional`, ejecuta `check` y `build` de Astro y
ambos servicios, y construye las dos imágenes Docker. Usa placeholders para
build y no credenciales de producción.

Los proyectos Vercel existentes son `web-sapisco`,
`api-sapisco-tickets` y `api-sapisco-reports`. Terraform conserva repositorio,
rama, framework y directorios reales; no gestiona secretos, variables de
entorno ni dominios.

### Comprobado

- `terraform fmt` y `terraform validate` pasaron.
- Los tres proyectos fueron creados manualmente e importados; el plan posterior
  devolvió `No changes. Your infrastructure matches the configuration.`
- La configuración no ejecuta `apply` ni `destroy` como parte del cierre.

### Pendiente

- Confirmar en GitHub la ejecución del workflow después de publicar los
  archivos, si aún no existe una ejecución visible.
- El estado Terraform sigue siendo local; no se ha configurado un backend
  remoto protegido.

## Dashboard y reportes ADMIN

Implementado: Inicio ADMIN automático del mes actual en America/Lima con cinco
KPIs y tres gráficos; Reportes Incidencias y Vigentes con filtros, paginación
server-side y exportaciones. Resoluciones, Cancelaciones y Primera atención
continúan pendientes.

Las migraciones nuevas de reportes fueron probadas en Recovery. El remoto tiene
objetos RPC confirmados, pero no tiene historial de migraciones registrado; no
se ejecutó `repair` ni `db push`. Debe compararse/aplicarse mediante un paso
operativo separado.

## Monitoreo y respuesta ante fallos

### Implementado y comprobado

- Compose tiene healthchecks HTTP para `tickets` (`3001/health`) y `reports`
  (`3002/health`), vinculados a `127.0.0.1` en local.
- Las APIs registran errores controlados y eventos básicos sin imprimir tokens.
- Vercel conserva logs de build y runtime desde el dashboard.
- Supabase ofrece logs, observabilidad y métricas desde el dashboard; la
  restauración local valida conteos, FK, secuencias, funciones, triggers y RLS.

### Procedimiento operativo

1. Revisar el estado del despliegue y logs de build/runtime en Vercel.
2. Comprobar el endpoint `/health` de la API afectada y revisar logs sin
   exponer credenciales.
3. Si el fallo coincide con el último despliegue, usar rollback de Vercel y
   conservar la evidencia del error.
4. Para local, ejecutar `docker compose ps` y
   `docker compose logs --tail=100 tickets reports`; reconstruir solo después
   de identificar la causa.
5. Para datos, no restaurar producción directamente: crear un entorno local
   aislado, validar el dump y planificar cualquier recuperación remota con
   revisión y autorización separadas.

### Pendiente

No hay alertas externas, SLO/SLA contractual, log drain, rotación automática
ni on-call implementados. Los healthchecks no prueban autenticación, RLS ni
conectividad real con Supabase.

## Costos, consumo y límites

No se afirma un importe final ni gratuidad: depende del plan, región, uso,
impuestos, cuenta y cambios de precios.

### Vercel

Consultar **Dashboard → Team → Usage/Billing** y revisar por proyecto
invocaciones, CPU/memoria, transferencias, builds, almacenamiento y logs.
Configurar presupuesto, alertas y límites de gasto en la configuración del
equipo antes de habilitar consumo adicional.

Como referencia oficial vigente al preparar este cierre, Vercel publica Hobby
`$0/mes` para uso personal/no comercial, Pro desde `$20/mes` y Enterprise con
precio personalizado. También publica límites como 100 deployments diarios
en Hobby, 45 minutos máximos de build y límites de funciones, red y logs.
Verificar siempre la cuenta real:

- [Vercel Pricing](https://vercel.com/pricing)
- [Vercel Limits](https://vercel.com/docs/limits)
- [Manage and optimize usage](https://vercel.com/docs/pricing/manage-and-optimize-usage)

### Supabase

Consultar **Dashboard → Organization → Usage** y **Billing**: compute por
proyecto, disco, egress, Storage, MAU de Auth, Realtime, logs y respaldos.
Configurar spend cap en organizaciones de pago y revisar pausas/límites del
plan Free. No crear proyectos adicionales ni habilitar add-ons sin presupuesto
aprobado.

La documentación oficial consultada publica Free desde `$0/mes` con límites
de proyecto, base, egress y Storage; Pro desde `$25/mes`, con compute y uso
adicional según consumo. Los importes y límites pueden cambiar:

- [Supabase Pricing](https://supabase.com/pricing)
- [Compute and Disk](https://supabase.com/docs/guides/platform/compute-and-disk)
- [Cost control](https://supabase.com/docs/guides/platform/cost-control)

## Matriz breve de pruebas y evidencias

| Área | Evidencia | Estado |
| --- | --- | --- |
| Web TypeScript/Astro | `npm run check` en instalación limpia: 0 errores | Comprobado |
| Web SSR | `npm run build`; carga del artefacto Vercel SSR | Comprobado |
| Servicios | `check` y `build` de tickets y reports | Comprobado |
| Docker | Construcción de ambas imágenes | Comprobado |
| Dependencias | `npm audit`: raíz y ambos servicios sin vulnerabilidades; sin `--force` | Comprobado |
| CI | Workflow para PR y `main` con placeholders | Implementado; ejecución GitHub pendiente si no está visible |
| Vercel | Tres proyectos existentes importados; plan Terraform sin cambios | Comprobado |
| Supabase/RLS | Migraciones, políticas y funciones incluidas en el dump | Comprobado localmente |
| Recuperación | 3 roles, 5 áreas, 4 usuarios, 5 categorías, 26 tickets, 74 historiales; FK/huérfanos 0; secuencia 26/26 | Comprobado |
| Auth/Storage | Cuatro identidades ficticias locales para FK; sin contraseñas/sesiones/archivos | Limitación documentada |
| Producción | No se ejecutaron pruebas destructivas ni restauración remota | Pendiente operativo |

| Funcionalidad | Evidencia que capturar | Qué demuestra | Limitación |
| --- | --- | --- | --- |
| Inicio ADMIN | Captura con mes, KPIs y tres gráficos | Datos mensuales y vigentes separados | Requiere sesión ADMIN real |
| Incidencias | Dos filtros, tabla/paginación y XLSX/PDF | Parámetros y exportación coherentes | Revisión visual de archivos pendiente |
| Vigentes | Fecha de corte, filtros, total y prioridad | Fotografía local del soporte | No congela datos futuros |
| PDF/Excel | Archivos abiertos con varias páginas | Columnas, tipos y formato | Visor gráfico no disponible aquí |
| Docker Reports | `ps`, health y logs tras reconstrucción | Imagen nueva y ruta registrada | No actualiza cloud por sí solo |
| CI | Ejecución de GitHub Actions | Checks e imágenes en runner | Ejecución pendiente si no está visible |
| Terraform | Import y plan sin cambios | Configuración importada | Estado local sin backend protegido |
| Restauración | Conteos, FK, secuencia y RLS en Recovery | Restauración de negocio aislada | No recupera Auth/Storage |

## Guion de demostración: 5–7 minutos

1. **0:00–0:45 — Contexto:** explicar web SSR, dos APIs, Supabase y los tres
   proyectos Vercel.
2. **0:45–2:15 — Flujo de tickets:** iniciar sesión con usuario ficticio,
   crear ticket, mostrar área inferida y consultar el detalle/historial.
3. **2:15–3:15 — Soporte:** mostrar bandeja técnica, toma atómica, asignación,
   resolución y confirmación/reapertura según el rol.
4. **3:15–4:00 — Reportes:** entrar como ADMIN, generar Incidencias y Vigentes,
   revisar filtros, paginación y exportaciones.
5. **4:00–4:45 — Calidad:** mostrar `.github/workflows/ci.yml`, los checks y la
   construcción Docker; aclarar que CI no duplica el CD de Vercel.
6. **4:45–5:30 — Infraestructura:** mostrar `terraform plan` sin cambios,
   `prevent_destroy` y la separación de secretos/estado.
7. **5:30–6:30 — Continuidad:** mostrar `docs/respaldo-recuperacion.md`, el
   entorno `supabase-recovery` y los conteos restaurados.
8. **6:30–7:00 — Límites:** aclarar que Auth/Storage no fueron recuperados y
   presentar costos, monitoreo y mejoras futuras.

## Limitaciones y mejoras futuras

- Auth, contraseñas, sesiones, identidades reales y Storage no forman parte del
  dump de negocio; gestionar una estrategia específica de exportación segura
  si el sistema deja de ser académico.
- No hay comentarios, adjuntos, chat Realtime, notificaciones externas, SLA
  contractual ni canal público; fueron pospuestos deliberadamente.
- No hay alertas automáticas, backend Terraform remoto, rotación automática de
  secretos ni pruebas E2E contra producción.
- Futuras etapas: pruebas E2E aisladas, alertas y retención de logs, backup
  remoto cifrado con política de retención, restauraciones periódicas
  ensayadas, revisión de costos y hardening de Auth/Storage.
