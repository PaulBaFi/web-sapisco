create or replace function public.resolver_ticket_controlado(p_ticket_id uuid, p_resolucion text)
returns public.tickets language plpgsql security definer set search_path = public, pg_temp
as $$
declare actor_id uuid := auth.uid(); actor_role text; assigned_technician uuid; current_state text; resolved_ticket public.tickets;
begin
    select u.rol_codigo into actor_role from public.usuarios u where u.id = actor_id and u.activo = true;
    if actor_id is null or actor_role is null or actor_role not in ('TECNICO', 'ADMIN') then raise exception using errcode = '42501', message = 'No tienes permiso para resolver este ticket'; end if;
    if p_resolucion is null or char_length(trim(p_resolucion)) not between 10 and 3000 then raise exception using errcode = '22023', message = 'La resolución debe tener entre 10 y 3000 caracteres'; end if;
    select t.tecnico_id, t.estado into assigned_technician, current_state from public.tickets t where t.id = p_ticket_id;
    if not found then raise exception using errcode = 'P0002', message = 'El ticket no está disponible para resolverlo'; end if;
    if actor_role = 'TECNICO' and assigned_technician is distinct from actor_id then raise exception using errcode = '42501', message = 'No tienes permiso para resolver este ticket'; end if;
    if current_state <> 'EN_PROGRESO' then raise exception using errcode = 'P0002', message = 'El ticket no está disponible para resolverlo'; end if;
    update public.tickets t set estado = 'RESUELTO', resolucion = trim(p_resolucion), fecha_resolucion = now() where t.id = p_ticket_id and t.estado = 'EN_PROGRESO' returning t.* into resolved_ticket;
    if not found then raise exception using errcode = 'P0002', message = 'El ticket no está disponible para resolverlo'; end if;
    return resolved_ticket;
end;
$$;

create or replace function public.cerrar_ticket_controlado(p_ticket_id uuid)
returns public.tickets language plpgsql security definer set search_path = public, pg_temp
as $$
declare actor_id uuid := auth.uid(); current_owner uuid; current_state text; closed_ticket public.tickets;
begin
    if actor_id is null or not exists (select 1 from public.usuarios where id = actor_id and activo = true) then raise exception using errcode = '42501', message = 'Perfil activo requerido'; end if;
    select t.solicitante_id, t.estado into current_owner, current_state from public.tickets t where t.id = p_ticket_id;
    if not found then raise exception using errcode = 'P0002', message = 'El ticket no está disponible para cerrarlo'; end if;
    if current_owner is distinct from actor_id then raise exception using errcode = '42501', message = 'Solo el solicitante propietario puede cerrar este ticket'; end if;
    if current_state <> 'RESUELTO' then raise exception using errcode = 'P0002', message = 'El ticket no está disponible para cerrarlo'; end if;
    update public.tickets t set estado = 'CERRADO', fecha_cierre = now() where t.id = p_ticket_id and t.estado = 'RESUELTO' and t.solicitante_id = actor_id returning t.* into closed_ticket;
    if not found then raise exception using errcode = 'P0002', message = 'El ticket no está disponible para cerrarlo'; end if;
    return closed_ticket;
end;
$$;

create or replace function public.reabrir_ticket_controlado(p_ticket_id uuid, p_motivo text)
returns public.tickets language plpgsql security definer set search_path = public, pg_temp
as $$
declare actor_id uuid := auth.uid(); current_owner uuid; current_state text; reopened_ticket public.tickets;
begin
    if actor_id is null or not exists (select 1 from public.usuarios where id = actor_id and activo = true) then raise exception using errcode = '42501', message = 'Perfil activo requerido'; end if;
    if p_motivo is null or char_length(trim(p_motivo)) not between 3 and 1000 then raise exception using errcode = '22023', message = 'El motivo debe tener entre 3 y 1000 caracteres'; end if;
    select t.solicitante_id, t.estado into current_owner, current_state from public.tickets t where t.id = p_ticket_id;
    if not found then raise exception using errcode = 'P0002', message = 'El ticket no está disponible para reabrirlo'; end if;
    if current_owner is distinct from actor_id then raise exception using errcode = '42501', message = 'Solo el solicitante propietario puede reabrir este ticket'; end if;
    if current_state <> 'RESUELTO' then raise exception using errcode = 'P0002', message = 'El ticket no está disponible para reabrirlo'; end if;
    perform set_config('app.ticket_history_detail', trim(p_motivo), true);
    update public.tickets t set estado = 'EN_PROGRESO', resolucion = null, fecha_resolucion = null where t.id = p_ticket_id and t.estado = 'RESUELTO' and t.solicitante_id = actor_id returning t.* into reopened_ticket;
    if not found then raise exception using errcode = 'P0002', message = 'El ticket no está disponible para reabrirlo'; end if;
    return reopened_ticket;
end;
$$;

revoke all on function public.resolver_ticket_controlado(uuid, text) from public, anon, authenticated;
revoke all on function public.cerrar_ticket_controlado(uuid) from public, anon, authenticated;
revoke all on function public.reabrir_ticket_controlado(uuid, text) from public, anon, authenticated;
grant execute on function public.resolver_ticket_controlado(uuid, text) to authenticated;
grant execute on function public.cerrar_ticket_controlado(uuid) to authenticated;
grant execute on function public.reabrir_ticket_controlado(uuid, text) to authenticated;
