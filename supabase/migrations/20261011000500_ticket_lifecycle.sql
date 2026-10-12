create or replace function public.registrar_historial_ticket()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    actor uuid;
    history_detail text := nullif(current_setting('app.ticket_history_detail', true), '');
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
        insert into public.historial_ticket (ticket_id, actor_id, evento, estado_anterior, estado_nuevo, detalle)
        values (new.id, actor, 'ESTADO', old.estado, new.estado, history_detail);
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

create or replace function public.cerrar_ticket_controlado(p_ticket_id uuid)
returns public.tickets
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    actor_id uuid := auth.uid();
    closed_ticket public.tickets;
begin
    if actor_id is null or not exists (select 1 from public.usuarios where id = actor_id and activo = true) then
        raise exception using errcode = '42501', message = 'Perfil activo requerido';
    end if;

    update public.tickets t
    set estado = 'CERRADO', fecha_cierre = now()
    where t.id = p_ticket_id
      and t.solicitante_id = actor_id
      and t.estado = 'RESUELTO'
    returning t.* into closed_ticket;

    if not found then
        raise exception using errcode = 'P0002', message = 'El ticket no está disponible para cerrarlo';
    end if;
    return closed_ticket;
end;
$$;

create or replace function public.reabrir_ticket_controlado(
    p_ticket_id uuid,
    p_motivo text
)
returns public.tickets
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    actor_id uuid := auth.uid();
    reopened_ticket public.tickets;
begin
    if actor_id is null or not exists (select 1 from public.usuarios where id = actor_id and activo = true) then
        raise exception using errcode = '42501', message = 'Perfil activo requerido';
    end if;
    if p_motivo is null or char_length(trim(p_motivo)) not between 3 and 1000 then
        raise exception using errcode = '22023', message = 'El motivo debe tener entre 3 y 1000 caracteres';
    end if;

    perform set_config('app.ticket_history_detail', trim(p_motivo), true);
    update public.tickets t
    set estado = 'EN_PROGRESO',
        resolucion = null,
        fecha_resolucion = null
    where t.id = p_ticket_id
      and t.solicitante_id = actor_id
      and t.estado = 'RESUELTO'
    returning t.* into reopened_ticket;

    if not found then
        raise exception using errcode = 'P0002', message = 'El ticket no está disponible para reabrirlo';
    end if;
    return reopened_ticket;
end;
$$;

revoke all on function public.resolver_ticket_controlado(uuid, text) from public, anon, authenticated;
revoke all on function public.cerrar_ticket_controlado(uuid) from public, anon, authenticated;
revoke all on function public.reabrir_ticket_controlado(uuid, text) from public, anon, authenticated;
grant execute on function public.resolver_ticket_controlado(uuid, text) to authenticated;
grant execute on function public.cerrar_ticket_controlado(uuid) to authenticated;
grant execute on function public.reabrir_ticket_controlado(uuid, text) to authenticated;
