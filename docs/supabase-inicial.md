# Supabase inicial

Esta etapa crea el esquema, las lecturas autorizadas y las políticas RLS.
No implementa login, endpoints, escritura de tickets ni conexión de Astro o
`services/tickets` con Supabase.

## Archivos y orden

Aplicar en este orden desde el **SQL Editor** de un proyecto Supabase nuevo:

1. `supabase/migrations/20261009000100_initial_schema.sql`
2. `supabase/migrations/20261009000200_rls.sql`
3. `supabase/seed.sql`

Pega y ejecuta cada archivo completo, esperando que termine correctamente
antes de pasar al siguiente. `seed.sql` **no se ejecuta automáticamente** al
pegar una migración en el SQL Editor: hay que abrirlo y ejecutarlo aparte.

En un flujo posterior con Supabase CLI se podrán aplicar las migraciones con
`supabase db push`; esta tarea no inicia un proyecto remoto ni requiere
credenciales.

## Modelo resumido

- `roles`: `SOLICITANTE`, `TECNICO` y `ADMIN`.
- `areas`: áreas de pertenencia del usuario.
- `usuarios`: perfil asociado uno a uno con `auth.users`; contiene nombre,
  área, rol y estado activo.
- `categorias`: catálogo inicial de cinco categorías.
- `tickets`: código `TCK-00000001` generado por una secuencia de base,
  solicitante, área, técnico opcional, prioridad, estado y fechas de
  seguimiento.
- `historial_ticket`: cambios de estado, prioridad y técnico. Un trigger lo
  genera al crear o modificar un ticket; no hay políticas de escritura para
  usuarios cliente.

Las restricciones de texto, prioridad, estado, fechas de resolución,
cancelación y cierre están en la base. Las transiciones completas, las
asignaciones y las validaciones de actor se implementarán junto con las
operaciones controladas en una etapa posterior.

## RLS y lecturas permitidas

Todas las tablas tienen RLS habilitado y forzado. No hay políticas para
`anon`, ni políticas `insert`, `update` o `delete` para `authenticated`.
Por tanto, las escrituras de negocio desde el cliente permanecen bloqueadas.

- Un usuario activo consulta su propio perfil.
- Un solicitante activo consulta sus tickets.
- Un técnico activo consulta sus tickets propios, los asignados a él y los
  abiertos sin asignar.
- Un administrador activo consulta todos los tickets.
- El historial solo se puede leer cuando se puede leer su ticket.
- Usuarios inactivos no pasan las funciones de autorización para datos de
  negocio.

Las políticas consultan funciones `SECURITY DEFINER` con `search_path`
fijado, en lugar de consultar políticas de `usuarios` desde sí misma. Esto
evita RLS recursivo.

El rol no se toma de metadatos editables de Auth ni de datos enviados por el
navegador: se obtiene de `public.usuarios.rol_codigo`.

## Crear tres cuentas de prueba

El registro público debe permanecer deshabilitado en **Authentication >
Providers > Email**. Crea manualmente tres usuarios desde **Authentication >
Users > Add user** con correos ficticios de tu laboratorio. No guardes aquí
las contraseñas.

Después de crear cada cuenta, copia únicamente su UUID desde el panel y
ejecuta en el SQL Editor, sustituyendo los marcadores:

```sql
insert into public.usuarios (id, nombre, area_id, rol_codigo)
values
  ('<uuid-solicitante>', 'Usuario Solicitante',
   (select id from public.areas where nombre = 'Operaciones'), 'SOLICITANTE'),
  ('<uuid-tecnico>', 'Usuario Técnico',
   (select id from public.areas where nombre = 'Tecnología'), 'TECNICO'),
  ('<uuid-admin>', 'Usuario Administrador',
   (select id from public.areas where nombre = 'Administración'), 'ADMIN');
```

El SQL Editor actúa como propietario y puede ejecutar esta asociación
administrativa. En la aplicación futura, solo una operación de administración
validada podrá cambiar roles o `activo`; un usuario no tendrá políticas para
modificar su propio rol ni activarse a sí mismo.

## Comprobación RLS con identidades reales

Una consulta ejecutada como propietario en el SQL Editor **no demuestra** que
RLS funcione para el cliente. La prueba debe usar el `anon key` del proyecto
solo como clave pública y una sesión real de cada cuenta:

1. Inicia sesión con el usuario solicitante, técnico o administrador mediante
   un cliente local de prueba que use la URL y `anon key` del proyecto.
2. Consulta `roles`, `areas`, `categorias`, `usuarios`, `tickets` y
   `historial_ticket` con el token de esa sesión.
3. Repite con una sesión inactiva y confirma que no recibe catálogos ni
   tickets.
4. Repite una petición sin token (`anon`) y confirma que no recibe filas.
5. Comprueba que intentos de `insert`, `update` y `delete` desde el cliente
   reciben permiso denegado.

Ejemplo de lectura con `curl` usando una sesión obtenida previamente (no
pegues tokens en Git ni en esta documentación):

```powershell
$headers = @{ apikey = $env:SUPABASE_ANON_KEY; Authorization = "Bearer $env:SUPABASE_ACCESS_TOKEN" }
Invoke-RestMethod "$env:SUPABASE_URL/rest/v1/tickets?select=id,codigo,estado" -Headers $headers
```

Para probar explícitamente `anon`:

```powershell
$headers = @{ apikey = $env:SUPABASE_ANON_KEY }
Invoke-RestMethod "$env:SUPABASE_URL/rest/v1/tickets?select=id" -Headers $headers
```

No se ejecutó esta validación remota porque no se proporcionaron credenciales
ni se inició sesión. Queda pendiente realizarla en el proyecto nuevo con las
tres identidades reales. También puede hacerse en un entorno local aislado
con Supabase CLI, pero este entorno no tiene un proyecto local Supabase
inicializado.
