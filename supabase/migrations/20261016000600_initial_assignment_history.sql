create or replace function public.asignar_ticket_controlado(
    p_ticket_id uuid,
    p_tecnico_id uuid,
    p_tecnico_actual_id uuid default null
)
returns public.tickets
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    actor_id uuid := auth.uid();
    actor_role text;
    assigned public.tickets;
begin
    select u.rol_codigo into actor_role
    from public.usuarios u
    where u.id = actor_id and u.activo = true;

    if actor_id is null or actor_role <> 'ADMIN' then
        raise exception using errcode = '42501', message = 'Solo un administrador puede asignar tickets';
    end if;
    if not exists (
        select 1 from public.usuarios
        where id = p_tecnico_id and rol_codigo = 'TECNICO' and activo = true
    ) then
        raise exception using errcode = '22023', message = 'El técnico no está activo';
    end if;

    update public.tickets
    set tecnico_id = p_tecnico_id,
        estado = case when estado = 'ABIERTO' then 'EN_PROGRESO' else estado end,
        fecha_primera_atencion = coalesce(fecha_primera_atencion, now())
    where id = p_ticket_id
      and estado in ('ABIERTO', 'EN_PROGRESO')
      and tecnico_id is null
      and p_tecnico_actual_id is null
    returning * into assigned;

    if not found then
        raise exception using errcode = 'P0002', message = 'El ticket ya tiene un técnico asignado';
    end if;
    return assigned;
end;
$$;

revoke all on function public.asignar_ticket_controlado(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.asignar_ticket_controlado(uuid, uuid, uuid) to authenticated;

create or replace function public.obtener_historial_ticket(p_ticket_id uuid)
returns table (
    id uuid,
    actor_id uuid,
    actor_nombre text,
    evento text,
    estado_anterior text,
    estado_nuevo text,
    prioridad_anterior text,
    prioridad_nueva text,
    tecnico_anterior uuid,
    tecnico_anterior_nombre text,
    tecnico_nuevo uuid,
    tecnico_nuevo_nombre text,
    detalle text,
    created_at timestamptz,
    tecnico_actual_nombre text
)
language sql
security definer
set search_path = public, pg_temp
as $$
    select h.id,
           h.actor_id,
           actor.nombre,
           h.evento,
           h.estado_anterior,
           h.estado_nuevo,
           h.prioridad_anterior,
           h.prioridad_nueva,
           h.tecnico_anterior,
           previous_technician.nombre,
           h.tecnico_nuevo,
           next_technician.nombre,
           h.detalle,
           h.created_at,
           current_technician.nombre
    from public.historial_ticket h
    left join public.usuarios actor on actor.id = h.actor_id
    left join public.usuarios previous_technician on previous_technician.id = h.tecnico_anterior
    left join public.usuarios next_technician on next_technician.id = h.tecnico_nuevo
    left join public.tickets current_ticket on current_ticket.id = h.ticket_id
    left join public.usuarios current_technician on current_technician.id = current_ticket.tecnico_id
    where h.ticket_id = p_ticket_id
      and app.puede_ver_ticket(p_ticket_id)
    order by h.created_at asc, h.id asc;
$$;

revoke all on function public.obtener_historial_ticket(uuid) from public, anon, authenticated;
grant execute on function public.obtener_historial_ticket(uuid) to authenticated;

create or replace function public.resolver_ticket_controlado(
    p_ticket_id uuid,
    p_resolucion text
)
returns public.tickets
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    actor_id uuid := auth.uid();
    actor_role text;
    resolved_ticket public.tickets;
begin
    select u.rol_codigo into actor_role
    from public.usuarios u
    where u.id = actor_id and u.activo = true;

    if actor_id is null or actor_role is null then
        raise exception using errcode = '42501', message = 'Perfil activo requerido';
    end if;
    if actor_role not in ('TECNICO', 'ADMIN') then
        raise exception using errcode = '42501', message = 'No tienes permiso para resolver este ticket';
    end if;
    if p_resolucion is null or char_length(trim(p_resolucion)) not between 10 and 3000 then
        raise exception using errcode = '22023', message = 'La resolución debe tener entre 10 y 3000 caracteres';
    end if;

    perform set_config('app.ticket_history_detail', trim(p_resolucion), true);
    update public.tickets t
    set estado = 'RESUELTO',
        resolucion = trim(p_resolucion),
        fecha_resolucion = now()
    where t.id = p_ticket_id
      and t.estado = 'EN_PROGRESO'
      and (actor_role = 'ADMIN' or t.tecnico_id = actor_id)
    returning t.* into resolved_ticket;

    if not found then
        raise exception using errcode = 'P0002', message = 'El ticket no está disponible para resolverlo';
    end if;
    return resolved_ticket;
end;
$$;

revoke all on function public.resolver_ticket_controlado(uuid, text) from public, anon, authenticated;
grant execute on function public.resolver_ticket_controlado(uuid, text) to authenticated;
