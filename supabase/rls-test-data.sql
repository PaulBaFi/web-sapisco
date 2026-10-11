begin;

-- Sustituye estos tres correos por los usados en Authentication > Users.
-- Este script solo inserta tickets nuevos y no modifica ni borra existentes.
do $$
begin
    if exists (
        select 1
        from (values
            ('michaelperezgarcia0@gmail.com'),
            ('paulalexisbarahonafigueroa@gmail.com'),
            ('paulalexisbf0104@gmail.com')
        ) as expected(email)
        where not exists (
            select 1
            from auth.users au
            where lower(au.email) = lower(expected.email)
        )
    ) then
        raise exception 'Falta al menos una cuenta Auth de prueba; revisa los tres correos del script.';
    end if;

    if exists (
        select 1
        from (values
            ('michaelperezgarcia0@gmail.com', 'SOLICITANTE'),
            ('paulalexisbarahonafigueroa@gmail.com', 'TECNICO'),
            ('paulalexisbf0104@gmail.com', 'ADMIN')
        ) as expected(email, rol)
        where not exists (
            select 1
            from auth.users au
            join public.usuarios u on u.id = au.id
            where lower(au.email) = lower(expected.email)
              and u.rol_codigo = expected.rol
              and u.activo = true
        )
    ) then
        raise exception 'Falta un perfil activo con el rol esperado; revisa public.usuarios.';
    end if;

    if not exists (select 1 from public.categorias where nombre = 'Otros' and activo = true) then
        raise exception 'Falta la categoría activa Otros.';
    end if;

    if exists (
        select 1
        from public.tickets
        where titulo in (
            '[RLS-PRUEBA] Solicitante abierto',
            '[RLS-PRUEBA] Administrador abierto',
            '[RLS-PRUEBA] Administrador asignado tecnico',
            '[RLS-PRUEBA] Administrador asignado admin'
        )
    ) then
        raise exception 'Ya existe al menos un ticket RLS-PRUEBA; conserva sus IDs y no ejecutes este script de nuevo.';
    end if;
end;
$$;

-- 1. Ticket del solicitante, abierto y sin asignar.
insert into public.tickets (titulo, descripcion, categoria_id, prioridad, estado, solicitante_id, area_id)
select
    '[RLS-PRUEBA] Solicitante abierto',
    'Ticket de prueba RLS creado por el solicitante.',
    c.id,
    'baja',
    'ABIERTO',
    u.id,
    u.area_id
from auth.users au
join public.usuarios u on u.id = au.id
join public.categorias c on c.nombre = 'Otros'
where lower(au.email) = lower('michaelperezgarcia0@gmail.com')
returning id, codigo, titulo;

-- 2. Ticket del administrador, abierto y sin asignar.
insert into public.tickets (titulo, descripcion, categoria_id, prioridad, estado, solicitante_id, area_id)
select
    '[RLS-PRUEBA] Administrador abierto',
    'Ticket de prueba RLS creado por el administrador.',
    c.id,
    'media',
    'ABIERTO',
    u.id,
    u.area_id
from auth.users au
join public.usuarios u on u.id = au.id
join public.categorias c on c.nombre = 'Otros'
where lower(au.email) = lower('paulalexisbf0104@gmail.com')
returning id, codigo, titulo;

-- 3. Ticket del administrador, asignado al técnico y en progreso.
insert into public.tickets (titulo, descripcion, categoria_id, prioridad, estado, solicitante_id, area_id, tecnico_id, fecha_primera_atencion)
select
    '[RLS-PRUEBA] Administrador asignado tecnico',
    'Ticket de prueba RLS asignado al técnico.',
    c.id,
    'alta',
    'EN_PROGRESO',
    admin_user.id,
    admin_user.area_id,
    tecnico_user.id,
    now()
from public.usuarios admin_user
join auth.users admin_auth on admin_auth.id = admin_user.id
join public.usuarios tecnico_user on tecnico_user.rol_codigo = 'TECNICO'
join auth.users tecnico_auth on tecnico_auth.id = tecnico_user.id
join public.categorias c on c.nombre = 'Otros'
where lower(admin_auth.email) = lower('paulalexisbf0104@gmail.com')
  and lower(tecnico_auth.email) = lower('paulalexisbarahonafigueroa@gmail.com')
  and tecnico_user.activo = true
returning id, codigo, titulo;

-- 4. Ticket del administrador, asignado al administrador y en progreso.
insert into public.tickets (titulo, descripcion, categoria_id, prioridad, estado, solicitante_id, area_id, tecnico_id, fecha_primera_atencion)
select
    '[RLS-PRUEBA] Administrador asignado admin',
    'Ticket de prueba RLS asignado al administrador.',
    c.id,
    'media',
    'EN_PROGRESO',
    admin_user.id,
    admin_user.area_id,
    admin_user.id,
    now()
from public.usuarios admin_user
join auth.users admin_auth on admin_auth.id = admin_user.id
join public.categorias c on c.nombre = 'Otros'
where lower(admin_auth.email) = lower('paulalexisbf0104@gmail.com')
returning id, codigo, titulo;

commit;
