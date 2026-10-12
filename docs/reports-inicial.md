# Reportes básicos

## Preparación

Aplicar en Supabase, después de la migración 010:

```text
supabase/migrations/20261011001100_admin_reports.sql
```

La función `public.obtener_reportes_admin` valida `auth.uid()`, perfil activo
y rol `ADMIN`. Sus permisos quedan restringidos a `authenticated`; no usa
`service_role` y no amplía las políticas RLS de las tablas.

## Variables

Web (`.env.local` y Vercel):

```text
REPORTS_API_URL=http://127.0.0.1:3002
```

En producción debe ser el dominio HTTPS del servicio independiente. La API
usa en `services/reports/.env.local`:

```text
PORT=3002
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_PUBLISHABLE_KEY=<clave-publica>
```

No se imprimen ni se versionan valores reales.

## Local

```powershell
docker compose up --build -d tickets reports
docker compose ps
```

La API expone `GET /health` en `http://127.0.0.1:3002/health` y el resumen en
`GET /reports/summary`. La web consulta el servicio desde SSR y no expone el
Bearer al navegador.

## Reporte

La pantalla `/dashboard/reportes` permite filtrar por fechas de creación y
área. Las fechas de entrada se interpretan como días de `America/Lima` y se
comparan con timestamps UTC.

Incluye únicamente:

- conteos por estado;
- distribución por categoría y prioridad;
- promedio de primera atención, en minutos y con cantidad de casos;
- promedio de resolución vigente, en minutos y con cantidad de casos.

Se excluyen tiempos sin fecha válida y resoluciones invalidadas por reapertura.
Los promedios no se presentan como SLA.

## Estado de pruebas

`reports-api-check.mjs` comprueba anon, solicitante, técnico y ADMIN. Si la
migración no se ha aplicado, ADMIN devolverá un error de RPC y la prueba debe
quedar pendiente; no se debe declarar el reporte remoto como exitoso.

La comprobación independiente `scripts/reports-accuracy-check.mjs` compara la
respuesta de la API con agregados calculados directamente desde tickets y
categorías, sin llamar a la función SQL de reportes para el esperado. Se
probaron filtros vacíos, rango completo, área, día límite en `America/Lima` y
rango sin datos. Todas las comparaciones pasaron, incluyendo los conteos,
categorías, prioridades, promedios y casos incluidos; las reaperturas sin
resolución vigente quedaron fuera del promedio de resolución.
