-- Sustituye el correo por el de la segunda cuenta TECNICO.
-- Ejecuta primero únicamente este UPDATE.
update public.usuarios
set activo = false,
    updated_at = now()
where id = (
    select id from auth.users
    where lower(email) = lower('correo-segundo-tecnico@example.com')
)
and rol_codigo = 'TECNICO'
returning id, activo;

-- Recuperación: ejecuta después de completar la comprobación.
update public.usuarios
set activo = true,
    updated_at = now()
where id = (
    select id from auth.users
    where lower(email) = lower('correo-segundo-tecnico@example.com')
)
and rol_codigo = 'TECNICO'
returning id, activo;
