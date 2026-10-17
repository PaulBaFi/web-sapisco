# Tickets: API y flujo inicial

## Orden de preparación

1. Aplicar en Supabase:
   `supabase/migrations/20261011000300_controlled_ticket_creation.sql`.
2. Mantener bloqueadas las escrituras directas de `tickets`; la migración solo
   concede `EXECUTE` sobre `public.crear_ticket_controlado` a
   `authenticated`.
3. Configurar las variables de la API:

   ```text
   SUPABASE_URL=https://<project-ref>.supabase.co
   SUPABASE_PUBLISHABLE_KEY=<clave-publica>
   PORT=3001
   ```

   En local se pueden colocar en `services/tickets/.env.local`, copiando
   `services/tickets/.env.example`. Ese archivo está ignorado por Git.
4. Configurar la web en `.env.local`:

   ```text
   PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
   PUBLIC_SUPABASE_PUBLISHABLE_KEY=<clave-publica>
   TICKETS_API_URL=http://127.0.0.1:3001
   ```

5. Reconstruir el contenedor:

   ```powershell
   docker compose up --build -d
   docker compose ps
   ```

En Vercel, `TICKETS_API_URL` debe ser el dominio HTTPS del proyecto de la
API. La API también necesita `SUPABASE_URL` y
`SUPABASE_PUBLISHABLE_KEY` como variables del proyecto. No se usa
`service_role`.

## API disponible

- `GET /health`: público.
- `GET /categories`: requiere Bearer y perfil activo.
- `GET /tickets?page=1&pageSize=10`: requiere Bearer y siempre filtra por el
  solicitante autenticado.
- `GET /tickets/:id`: requiere Bearer y RLS decide si el recurso es visible.
- `POST /tickets`: requiere Bearer; solo acepta título, descripción, categoría
  y prioridad. La base obtiene solicitante y área, fuerza `ABIERTO`, deja el
  técnico en `NULL` y genera el código.
- `GET /tickets/bandeja/sin-asignar?page=1&pageSize=10`: requiere un perfil
  `TECNICO` o `ADMIN` activo y devuelve tickets `ABIERTO` sin técnico.
- `GET /tickets/bandeja/asignados?page=1&pageSize=10`: devuelve tickets
  `EN_PROGRESO` asignados al usuario autenticado.
- `POST /tickets/:id/tomar`: solo un técnico activo puede ejecutarlo. La
  operación atómica cambia el ticket a `EN_PROGRESO`, asigna el técnico y
  registra la primera atención e historial.

La API valida el token con `supabase.auth.getUser(token)` y consulta el perfil
activo con el mismo cliente Supabase por solicitud. Los errores de recursos no
visibles se presentan como `404` sin revelar si existe otro ticket.

## Prueba independiente

La configuración de esta prueba no reutiliza `scripts/rls-check.local.json`:

```powershell
Copy-Item scripts/tickets-api-check.example.json scripts/tickets-api-check.local.json
code scripts/tickets-api-check.local.json
node scripts/tickets-api-check.mjs
```

La prueba cubre sin token, token inválido, paginación, campos de identidad
falsificados, datos inválidos y categorías con sesión. La prueba crea un
ticket nuevo identificable mediante la operación autorizada; no modifica los
tickets existentes de las pruebas RLS. No imprime credenciales ni tokens.

Antes de declararla completa se debe añadir/verificar manualmente:

- categoría inactiva;
- usuario inactivo;
- detalle de ticket ajeno para solicitante;
- actor e historial creados por el trigger;
 - intento directo de escritura REST, que debe seguir devolviendo 401/403.

## Toma atómica

Aplicar primero:

```text
supabase/migrations/20261011000400_take_ticket.sql
```

Después reconstruir la API:

```powershell
docker compose up --build -d --force-recreate tickets
```

La sentencia `UPDATE ... WHERE estado = 'ABIERTO' AND tecnico_id IS NULL`
está dentro de una función `SECURITY DEFINER`; dos solicitudes simultáneas
solo pueden obtener la misma fila una vez. El segundo intento recibe conflicto
409 desde la API.

La comprobación concurrente requiere dos cuentas activas con rol `TECNICO` y
un ticket abierto sin asignar. No se debe simular si falta la segunda cuenta:
créala desde **Authentication → Users**, asocia su perfil en
`public.usuarios` con `rol_codigo = 'TECNICO'`, y usa dos sesiones reales para
enviar simultáneamente `POST /tickets/:id/tomar`.

## Ciclo de resolución y cierre

Aplicar después de la migración de toma:

```text
supabase/migrations/20261011000500_ticket_lifecycle.sql
```

Si la prueba detecta que una cuenta sin permiso recibe `409` aunque el estado
sea correcto, aplicar después:

```text
supabase/migrations/20261011000600_lifecycle_authorization_order.sql
```

Esta migración separa autorización (`403`) de transición inválida (`409`).

La lista administrativa de técnicos activos usa la operación controlada
`public.listar_tecnicos_activos()` porque la política RLS de `usuarios` solo
permite consultar el propio perfil directamente. Aplicar también:

```text
supabase/migrations/20261011000900_admin_active_technicians.sql
```

La corrección de la referencia ambigua de esa función se aplica con:

```text
supabase/migrations/20261011001000_fix_active_technicians_function.sql
```

## Asignación administrativa y cancelación

Aplicar después de las migraciones de ciclo:

```text
supabase/migrations/20261011000700_assignment_cancellation.sql
```

La protección de asignación inicial y el historial legible se completan con la
migración posterior:

```text
supabase/migrations/20261011000800_assignment_concurrency_guard.sql
supabase/migrations/20261016000600_initial_assignment_history.sql
```

El MVP solo permite asignar tickets sin técnico. La reasignación queda fuera
del alcance: el backend y la función SQL rechazan sobrescribir un técnico
existente, incluso si se envía una solicitud directa. La comprobación y la
asignación inicial ocurren en una única actualización SQL; una toma simultánea
desde Soporte solo puede tener un ganador y el conflicto informa que el ticket
ya tiene un técnico asignado.

Después reconstruir:

```powershell
docker compose up --build -d --force-recreate tickets
```

La asignación se realiza con `POST /tickets/:id/asignar` y exige un técnico
activo; el selector solo aparece para estados `ABIERTO` y `EN_PROGRESO` sin
técnico. La cancelación usa `POST /tickets/:id/cancelar` y exige motivo.
Ambas operaciones conservan las escrituras directas bloqueadas y registran el
actor mediante el trigger de historial.

Después reconstruir la API:

```powershell
docker compose up --build -d --force-recreate tickets
```

La prueba automatizada local es:

```powershell
node scripts/ticket-lifecycle-check.mjs
```

Crea un ticket nuevo identificado para la prueba y no modifica tickets
anteriores. Si la migración no está aplicada, se detiene antes de crear datos.

## Estado de esta etapa

Preparado en el código: API autenticada, operación SQL controlada, páginas de
listado/alta/detalle y comprobación independiente. La configuración ausente de
la API se corrigió cargando `services/tickets/.env.local` mediante Compose.
La migración `20261016000600_initial_assignment_history.sql` queda preparada
para aplicarse mediante el procedimiento autorizado del entorno; esta tarea no
ejecuta SQL remoto.

Sí se comprobó realmente:

- `npm run check` y `npm run build` de Astro, secuencialmente;
- `npm run check` y `npm run build` de `services/tickets`;
- `docker compose config`;
- reconstrucción del contenedor y estado `healthy`;
- `GET http://localhost:3001/health` devuelve `{"status":"ok","service":"tickets"}`;
- rechazo sin Bearer de `GET /tickets` con HTTP 401;
- token inválido rechazado por la API con HTTP 401;
- `tickets-api-check.mjs`: operaciones de autenticación, paginación,
  falsificación de identidad, validación y categorías correctas;
- `rls-check.mjs`: 24/24 comprobaciones correctas, incluyendo la operación
  controlada, estado `ABIERTO`, técnico nulo e historial con actor correcto;
- asignación inicial, cancelación y concurrencia: comprobadas con
  tickets nuevos;
- ADMIN activo: RPC y `GET /technicians` devolvieron dos técnicos y solo
  `id`, `nombre`, `area_id`;
- solicitante y técnico: RPC y `GET /technicians` devolvieron 403;
- ADMIN inactivo: RPC y `GET /technicians` devolvieron 403; la cuenta fue
  restaurada a `activo = true`;
- sintaxis de los scripts independientes.
