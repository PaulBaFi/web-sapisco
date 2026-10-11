create extension if not exists pgcrypto;

create sequence if not exists public.ticket_codigo_seq;

create table public.roles (
    codigo text primary key,
    nombre text not null unique,
    constraint roles_codigo_check check (codigo in ('SOLICITANTE', 'TECNICO', 'ADMIN'))
);

create table public.areas (
    id uuid primary key default gen_random_uuid(),
    nombre text not null unique,
    activo boolean not null default true,
    created_at timestamptz not null default now()
);

create table public.usuarios (
    id uuid primary key references auth.users (id) on delete restrict,
    nombre text not null check (char_length(trim(nombre)) between 2 and 120),
    area_id uuid not null references public.areas (id) on delete restrict,
    rol_codigo text not null references public.roles (codigo) on delete restrict,
    activo boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table public.categorias (
    id uuid primary key default gen_random_uuid(),
    nombre text not null unique,
    activo boolean not null default true,
    created_at timestamptz not null default now()
);

create table public.tickets (
    id uuid primary key default gen_random_uuid(),
    codigo text not null unique default ('TCK-' || lpad(nextval('public.ticket_codigo_seq')::text, 8, '0')),
    titulo text not null,
    descripcion text not null,
    categoria_id uuid not null references public.categorias (id) on delete restrict,
    prioridad text not null default 'media',
    estado text not null default 'ABIERTO',
    solicitante_id uuid not null references public.usuarios (id) on delete restrict,
    area_id uuid not null references public.areas (id) on delete restrict,
    tecnico_id uuid references public.usuarios (id) on delete restrict,
    created_at timestamptz not null default now(),
    fecha_primera_atencion timestamptz,
    fecha_resolucion timestamptz,
    fecha_cierre timestamptz,
    fecha_cancelacion timestamptz,
    resolucion text,
    motivo_cancelacion text,
    constraint tickets_titulo_check check (char_length(trim(titulo)) between 5 and 120),
    constraint tickets_descripcion_check check (char_length(trim(descripcion)) between 10 and 3000),
    constraint tickets_prioridad_check check (prioridad in ('baja', 'media', 'alta')),
    constraint tickets_estado_check check (estado in ('ABIERTO', 'EN_PROGRESO', 'RESUELTO', 'CERRADO', 'CANCELADO')),
    constraint tickets_resolucion_check check (
        (resolucion is null and fecha_resolucion is null)
        or (resolucion is not null and char_length(trim(resolucion)) between 10 and 3000 and fecha_resolucion is not null)
    ),
    constraint tickets_cancelacion_check check (
        (estado = 'CANCELADO' and motivo_cancelacion is not null and char_length(trim(motivo_cancelacion)) between 3 and 1000 and fecha_cancelacion is not null)
        or (estado <> 'CANCELADO' and motivo_cancelacion is null and fecha_cancelacion is null)
    ),
    constraint tickets_cierre_check check (
        (estado = 'CERRADO' and fecha_cierre is not null)
        or (estado <> 'CERRADO' and fecha_cierre is null)
    )
);

create table public.historial_ticket (
    id uuid primary key default gen_random_uuid(),
    ticket_id uuid not null references public.tickets (id) on delete cascade,
    actor_id uuid references public.usuarios (id) on delete set null,
    evento text not null,
    estado_anterior text,
    estado_nuevo text,
    prioridad_anterior text,
    prioridad_nueva text,
    tecnico_anterior uuid references public.usuarios (id) on delete set null,
    tecnico_nuevo uuid references public.usuarios (id) on delete set null,
    detalle text,
    created_at timestamptz not null default now(),
    constraint historial_evento_check check (evento in ('CREADO', 'ESTADO', 'PRIORIDAD', 'TECNICO'))
);

create index usuarios_area_id_idx on public.usuarios (area_id);
create index usuarios_rol_codigo_idx on public.usuarios (rol_codigo);
create index tickets_solicitante_id_idx on public.tickets (solicitante_id);
create index tickets_tecnico_id_idx on public.tickets (tecnico_id);
create index tickets_area_id_idx on public.tickets (area_id);
create index tickets_estado_idx on public.tickets (estado);
create index tickets_categoria_id_idx on public.tickets (categoria_id);
create index tickets_created_at_idx on public.tickets (created_at desc);
create index historial_ticket_ticket_id_created_at_idx on public.historial_ticket (ticket_id, created_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

create trigger usuarios_set_updated_at
before update on public.usuarios
for each row execute function public.set_updated_at();

create or replace function public.registrar_historial_ticket()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    actor uuid;
begin
    select u.id into actor
    from public.usuarios u
    where u.id = auth.uid();

    if tg_op = 'INSERT' then
        insert into public.historial_ticket (ticket_id, actor_id, evento, estado_nuevo, prioridad_nueva, tecnico_nuevo)
        values (new.id, actor, 'CREADO', new.estado, new.prioridad, new.tecnico_id);
        return new;
    end if;

    if old.estado is distinct from new.estado then
        insert into public.historial_ticket (ticket_id, actor_id, evento, estado_anterior, estado_nuevo)
        values (new.id, actor, 'ESTADO', old.estado, new.estado);
    end if;

    if old.prioridad is distinct from new.prioridad then
        insert into public.historial_ticket (ticket_id, actor_id, evento, prioridad_anterior, prioridad_nueva)
        values (new.id, actor, 'PRIORIDAD', old.prioridad, new.prioridad);
    end if;

    if old.tecnico_id is distinct from new.tecnico_id then
        insert into public.historial_ticket (ticket_id, actor_id, evento, tecnico_anterior, tecnico_nuevo)
        values (new.id, actor, 'TECNICO', old.tecnico_id, new.tecnico_id);
    end if;

    return new;
end;
$$;

create trigger tickets_registrar_historial
after insert or update of estado, prioridad, tecnico_id on public.tickets
for each row execute function public.registrar_historial_ticket();
