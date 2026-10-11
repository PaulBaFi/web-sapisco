# Verificación real de RLS

Esta comprobación es independiente de Astro y de `services/tickets`. Usa la
clave pública de Supabase y sesiones obtenidas con correo y contraseña. Nunca
usa `service_role`.

## Preparar la configuración local

Desde la raíz del proyecto:

```powershell
Copy-Item scripts/rls-check.example.json scripts/rls-check.local.json
code scripts/rls-check.local.json
```

Completa únicamente en `scripts/rls-check.local.json`:

- URL del proyecto Supabase.
- Clave pública/publishable key.
- Correo y contraseña de las tres cuentas Auth.
- Los cuatro UUID de tickets devueltos por `supabase/rls-test-data.sql`.

Ese archivo está excluido por `.gitignore`. No pegues sus valores en la
terminal, en Git ni en esta documentación. El script nunca imprime
contraseñas, claves ni tokens.

## Crear tickets de prueba

1. Sustituye en `supabase/rls-test-data.sql` los tres correos de ejemplo.
2. Ejecuta el archivo completo como propietario en el SQL Editor.
3. No lo ejecutes de nuevo: se detiene si detecta alguno de sus títulos.
4. Copia los cuatro `id` devueltos en `testTicketIds` del archivo local.

El script crea solamente:

- ticket del solicitante, abierto y sin asignar;
- ticket del administrador, abierto y sin asignar;
- ticket del administrador, asignado al técnico y en progreso;
- ticket del administrador, asignado al administrador y en progreso.

No borra ni actualiza tickets existentes.

## Ejecutar la comprobación

```powershell
node --check scripts/rls-check.mjs
node scripts/rls-check.mjs
```

El script inicia tres sesiones independientes y comprueba:

- `anon` no obtiene datos de `usuarios`, `tickets` ni `historial_ticket`;
- el solicitante solo ve su ticket de prueba;
- el técnico ve los dos abiertos sin asignar y el asignado a él;
- el técnico no ve el ticket asignado al administrador;
- el administrador ve los cuatro tickets;
- cada cuenta consulta su propio perfil;
- insertar, actualizar y borrar tickets no está permitido;
- los intentos de cambiar el rol propio no cambian el perfil;
- el intento de modificar historial no cambia el historial.

Las pruebas de escritura usan filtros por UUID concretos. Una respuesta HTTP
`2xx` con cero filas no se considera autorización: el script vuelve a leer
los datos y confirma que permanecen iguales. La inserción usa un UUID
sentinela; si una política incorrecta permitiera crearla, el script intenta
retirarla y marca la comprobación como fallida.

## Prueba reversible de usuario inactivo

La prueba usa solo la cuenta `SOLICITANTE` y conserva el mismo access token en
`scripts/rls-inactive-session.local.json`, un archivo ignorado por Git.

Primero inicia la sesión y comprueba el estado activo:

```powershell
node --check scripts/rls-inactive-check.mjs
node scripts/rls-inactive-check.mjs active
```

El resultado activo debe mostrar filas mayores que cero para roles, áreas,
categorías, tickets e historial. El comando guarda la sesión localmente y no
imprime el token.

Después ejecuta como propietario en el SQL Editor **solo el primer `update`**
de `supabase/rls-inactive-user.sql`, con el correo real del solicitante. El
`and rol_codigo = 'SOLICITANTE'` impide desactivar por accidente a otra cuenta.
El `returning` debe mostrar `activo = false`.

Con la misma sesión guardada, comprueba la pérdida de acceso:

```powershell
node scripts/rls-inactive-check.mjs inactive
```

Esta fase evalúa el contenido devuelto, no solo el HTTP: roles, áreas,
categorías, tickets e historial deben tener cero filas, tanto si Supabase
responde vacío como si responde 401/403.

Luego ejecuta como propietario el segundo `update` del mismo archivo, que
restablece `activo = true` y también devuelve la fila modificada.

Finalmente, sin iniciar sesión otra vez, usa el mismo token guardado:

```powershell
node scripts/rls-inactive-check.mjs reactivated
```

Debe recuperar filas autorizadas en las cinco lecturas.

Resumen de la secuencia manual:

1. Sustituye el correo de ejemplo.
2. Ejecuta `node scripts/rls-inactive-check.mjs active`.
3. Ejecuta el primer `update` SQL para desactivar.
4. Ejecuta `node scripts/rls-inactive-check.mjs inactive`.
5. Ejecuta el segundo `update` SQL para reactivar.
6. Ejecuta `node scripts/rls-inactive-check.mjs reactivated`.

No ejecutes esta prueba antes de guardar los resultados de las comprobaciones
normales. El cambio de `activo` se hace manualmente como propietario y no
forma parte del script de aplicación.

## Resultado actual

El script, la configuración de ejemplo y el SQL están preparados. La
comprobación activa se ejecutó realmente contra Supabase y pasó:

- roles: HTTP 200, 3 filas;
- áreas: HTTP 200, 5 filas;
- categorías: HTTP 200, 5 filas;
- tickets de prueba visibles: HTTP 200, 1 fila;
- historial visible: HTTP 200, 1 fila.

Las fases inactiva y reactivada todavía no se han ejecutado: requieren el
`update` manual entre ambas ejecuciones y deben documentarse con sus salidas
reales antes de declarar terminada esta prueba.

La fase inactiva ya se ejecutó realmente con la misma sesión guardada y pasó:

- roles: HTTP 200, 0 filas;
- áreas: HTTP 200, 0 filas;
- categorías: HTTP 200, 0 filas;
- tickets de prueba: HTTP 200, 0 filas;
- historial: HTTP 200, 0 filas.

La respuesta HTTP fue exitosa pero sin datos, por lo que la comprobación
evaluó correctamente el contenido y no solo el estado HTTP. La reactivación y
la recuperación de lecturas se completaron después.

La fase `reactivated` se ejecutó con la misma sesión guardada y pasó:

- roles: HTTP 200, 3 filas;
- áreas: HTTP 200, 5 filas;
- categorías: HTTP 200, 5 filas;
- tickets de prueba: HTTP 200, 1 fila;
- historial: HTTP 200, 1 fila.

Después de la comprobación se eliminó `scripts/rls-inactive-session.local.json`.
No se imprimieron tokens ni credenciales.
