-- Ejecuta como propietario en el SQL Editor, después de las comprobaciones RLS.
-- Sustituye el correo por el usuario que quieras desactivar temporalmente.
update public.usuarios
set activo = false,
    updated_at = now()
where id = (
    select u.id
    from auth.users u
    where lower(u.email) = lower('solicitante.sapisco@example.com')
)
and rol_codigo = 'SOLICITANTE'
returning id, activo;

select u.email, p.nombre, p.activo
from auth.users u
join public.usuarios p on p.id = u.id
where lower(u.email) = lower('solicitante.sapisco@example.com');

-- Con la sesión existente de ese usuario, repite las consultas del script.
-- Debe perder acceso a roles, áreas, categorías, tickets e historial.

-- Después de la comprobación, reactiva el perfil:
update public.usuarios
set activo = true,
    updated_at = now()
where id = (
    select u.id
    from auth.users u
    where lower(u.email) = lower('solicitante.sapisco@example.com')
)
and rol_codigo = 'SOLICITANTE'
returning id, activo;
