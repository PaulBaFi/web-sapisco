create or replace function public.crear_ticket_controlado(
    p_titulo text,
    p_descripcion text,
    p_categoria_id uuid,
    p_prioridad text
)
returns public.tickets
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    actor_id uuid := auth.uid();
    actor_area_id uuid;
    nuevo_ticket public.tickets;
begin
    if actor_id is null then
        raise exception using
            errcode = '42501',
            message = 'Sesión requerida';
    end if;

    select u.area_id
    into actor_area_id
    from public.usuarios u
    where u.id = actor_id
      and u.activo = true;

    if actor_area_id is null then
        raise exception using
            errcode = '42501',
            message = 'Perfil activo requerido';
    end if;

    if p_titulo is null or char_length(trim(p_titulo)) not between 5 and 120 then
        raise exception using
            errcode = '22023',
            message = 'El título debe tener entre 5 y 120 caracteres';
    end if;

    if p_descripcion is null or char_length(trim(p_descripcion)) not between 10 and 3000 then
        raise exception using
            errcode = '22023',
            message = 'La descripción debe tener entre 10 y 3000 caracteres';
    end if;

    if p_prioridad not in ('baja', 'media', 'alta') then
        raise exception using
            errcode = '22023',
            message = 'La prioridad no es válida';
    end if;

    if not exists (
        select 1
        from public.categorias c
        where c.id = p_categoria_id
          and c.activo = true
    ) then
        raise exception using
            errcode = '22023',
            message = 'La categoría no está disponible';
    end if;

    insert into public.tickets (
        titulo,
        descripcion,
        categoria_id,
        prioridad,
        estado,
        solicitante_id,
        area_id,
        tecnico_id
    )
    values (
        trim(p_titulo),
        trim(p_descripcion),
        p_categoria_id,
        p_prioridad,
        'ABIERTO',
        actor_id,
        actor_area_id,
        null
    )
    returning * into nuevo_ticket;

    return nuevo_ticket;
end;
$$;

revoke all on function public.crear_ticket_controlado(text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.crear_ticket_controlado(text, text, uuid, text) to authenticated;
