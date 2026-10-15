# Respaldo y recuperación de Supabase

Esta guía respalda y restaura el **esquema y los datos del negocio** en una
instancia local aislada. No ejecuta restauraciones en producción y los dumps
no se versionan. Los scripts invocan la CLI mediante `npx supabase`; no
dependen de una instalación global.

## Alcance

El script `scripts/supabase-backup.ps1` usa `supabase db dump` sobre el
proyecto enlazado y genera dos archivos locales en `backups/supabase/<fecha>`:

- `business-schema.sql`: esquemas `public` y `app`, tablas, funciones,
  triggers, políticas RLS, secuencias, índices y relaciones.
- `business-data.sql`: datos de esos esquemas.
- `manifest.txt`: fecha, nombres y hashes SHA-256 de los dos dumps.

La CLI de Supabase excluye esquemas administrados como `auth` y `storage` por
defecto. Por ello, un respaldo de `public` y `app` **no recupera
automáticamente** cuentas de `auth.users`, contraseñas, sesiones, identidades,
ni archivos o metadatos de Storage. En este modelo `public.usuarios.id` tiene
una FK hacia `auth.users.id`; la restauración local informa cuántos perfiles
no tienen una cuenta Auth local, sin inventar cuentas ni copiar credenciales.

Documentación oficial consultada:

- [Supabase CLI: instalación y desarrollo local](https://supabase.com/docs/guides/local-development/cli/getting-started)
- [Supabase CLI: `db dump`](https://supabase.com/docs/reference/cli/supabase-db-dump)
- [PostgreSQL: SQL dump y restauración](https://www.postgresql.org/docs/current/backup-dump.html)

## Primer paso si faltan herramientas

`npx supabase init` ya creó `supabase/config.toml` para el entorno normal. En
Windows se requiere Node.js, Docker Desktop y `npx`; no hace falta instalar
`pg_dump`, `pg_restore` ni `psql` porque el script de restauración usa un
cliente PostgreSQL dentro de Docker. Comprueba la CLI con:

```powershell
npx supabase --version
```

La configuración normal usa los puertos 54320–54324, tiene migraciones y seed
activos, y se usa solo para desarrollar o enlazar el proyecto. La recuperación
usa la configuración separada `supabase-recovery/supabase/config.toml`, con
`project_id = "web-sapisco-recovery"`, puertos 55420–55424 y migraciones/seed
desactivados. No copies migraciones ni `seed.sql` a ese directorio.

Docker Desktop debe estar iniciado. No ejecutes otro `npx supabase start` sobre
el entorno normal cuando vayas a restaurar; el script usará el entorno aislado.

```powershell
npx supabase start
```

La CLI crea `supabase/config.toml`. El script usa un cliente PostgreSQL dentro
de Docker, por lo que no exige instalar `psql` en Windows.

## Configuración local y credenciales

Para respaldar el proyecto enlazado, autentica la CLI y enlázala de forma
interactiva. No pongas contraseñas en los comandos ni en archivos versionados:

```powershell
npx supabase login
npx supabase link --project-ref <ref-del-proyecto>
```

La CLI puede conservar sus credenciales en el almacén local del sistema. Si
tu instalación requiere una variable, configúrala solo en la sesión actual;
no la imprimas ni la guardes en Git:

```powershell
$env:SUPABASE_ACCESS_TOKEN = Read-Host "SUPABASE_ACCESS_TOKEN"
```

Para la restauración local, el script exige la contraseña local en una
variable temporal y rechaza cualquier host que no sea loopback:

```powershell
$env:SUPABASE_LOCAL_DB_PASSWORD = Read-Host "Contraseña local de PostgreSQL"
```

El script de recuperación no acepta destinos configurables: usa host
`127.0.0.1`, puerto `55422`, usuario `postgres` y base `postgres`, definidos en
`supabase-recovery`. Solo la contraseña se recibe mediante
`SUPABASE_LOCAL_DB_PASSWORD` en memoria.

## Crear el respaldo

Ejecuta desde la raíz. `npx supabase db dump --linked` lee la configuración local
de enlace y solo ejecuta dumps de lectura; no ejecuta `db push`, `db reset` ni
modifica el proyecto remoto. El script no recibe ni imprime contraseñas:

```powershell
.\scripts\supabase-backup.ps1
```

Guarda el directorio generado en un medio protegido y separado del
repositorio. No copies los archivos a Git, tickets, logs ni imágenes Docker.

## Restaurar y demostrar en local

La restauración inicia `supabase-recovery` si no está activo, o verifica el
stack ya iniciado, y elimina **solo** los esquemas `public` y `app` de
PostgreSQL local en `127.0.0.1:55422` antes de aplicar el dump. Comprueba los
puertos 55420–55424 y rechaza cualquier destino que no sea el puerto local
fijo. No usa la configuración normal ni aplica sus migraciones o seed.

```powershell
.\scripts\supabase-restore-local.ps1 -BackupDirectory .\backups\supabase\<fecha>
```

El script extrae los UUID de `public.usuarios` del dump y crea primero filas
Auth locales ficticias con esos mismos UUID, correo local no utilizable y
contraseña vacía. No copia contraseñas, sesiones, identidades ni tokens. Así
las FK hacia `auth.users` se satisfacen de forma explícita. Después carga los
datos con restricciones y triggers activos. Los triggers pueden generar
historial durante la carga; esas filas locales se eliminan y se inserta luego
el bloque de `historial_ticket` respaldado completo. No se deshabilitan FK,
triggers ni restricciones, y el resultado falla si queda un perfil sin Auth
local o una relación huérfana. Después valida y muestra:

- conteos de `roles`, `areas`, `usuarios`, `categorias`, `tickets` e
  `historial_ticket`;
- relaciones de tickets con categorías, áreas y usuarios;
- relación del historial con tickets;
- que `ticket_codigo_seq` no quede por debajo del código máximo restaurado;
- cantidad de perfiles sin una fila local equivalente en `auth.users`, que debe
  ser `0` después de crear las identidades ficticias.

Las identidades creadas por el script solo permiten satisfacer relaciones en la
base local; no son cuentas recuperadas ni tienen credenciales utilizables. Para
probar login local se deben crear cuentas ficticias mediante el Auth local y
mantener sus UUID compatibles; nunca se trasladan contraseñas.

## Validación y limitaciones

### Evidencia ejecutada

El respaldo `backups/supabase/20261015-120518` se restauró en
`supabase-recovery`, PostgreSQL `127.0.0.1:55422`, sin reiniciar el entorno ni
borrar volúmenes. Resultado de la consulta posterior:

| Comprobación | Resultado |
| --- | ---: |
| `roles` | 3 |
| `areas` | 5 |
| `usuarios` | 4 |
| `categorias` | 5 |
| `tickets` | 26 |
| `historial_ticket` | 74 |
| Restricciones FK en `public/app` | 11 |
| Tickets con relaciones huérfanas | 0 |
| Historial con tickets/actores huérfanos | 0 |
| Perfiles sin `auth.users` local | 0 |
| `ticket_codigo_seq` / código máximo | 26 / 26 |
| Funciones `public/app` | 14 |
| Triggers de negocio | 2 |
| Políticas RLS de negocio | 6 |
| Tablas con RLS habilitado y forzado | 6 |

Las comprobaciones se hicieron con consultas de solo lectura después de la
restauración. `tickets` y `reports` no fueron reiniciados ni modificados.

Un dump lógico es una instantánea coherente de PostgreSQL, pero requiere
permisos suficientes para leer los objetos. La restauración puede requerir
ajustar propietarios o extensiones si el entorno local difiere del proyecto
remoto. El script conserva objetos de negocio, pero no garantiza una copia de
la configuración completa de la plataforma Supabase, secretos, Auth,
Storage, Edge Functions, dominios, webhooks ni configuraciones del dashboard.

## Siguiente paso exacto

La configuración local de `supabase/config.toml`, el enlace remoto y el entorno
aislado ya están preparados. Para una sesión futura, el enlace se realiza con:

```powershell
npx supabase link --project-ref <ref-del-proyecto>
```

El comando solicita las credenciales de forma interactiva; no las pegues en
la documentación. Antes de restaurar, configura solo en memoria:

```powershell
$env:SUPABASE_LOCAL_DB_PASSWORD = Read-Host "Contraseña local de recuperación"
```

La restauración ejecutada no copió contraseñas ni sesiones de producción: las
filas Auth locales creadas solo mantienen las FK y no son cuentas recuperadas.
Para pruebas de login se deben crear cuentas ficticias utilizables mediante el
Auth local, manteniendo esos UUID, nunca reconstruirlas desde el dump de
negocio.
