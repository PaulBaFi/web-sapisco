create or replace function public.asignar_ticket_controlado(p_ticket_id uuid, p_tecnico_id uuid)
returns public.tickets
language plpgsql security definer set search_path = public, pg_temp
as $$
declare actor_id uuid := auth.uid(); actor_role text; current_state text; current_tech uuid; assigned public.tickets;
begin
    select rol_codigo into actor_role from public.usuarios where id = actor_id and activo = true;
    if actor_id is null or actor_role <> 'ADMIN' then raise exception using errcode='42501', message='Solo un administrador puede asignar tickets'; end if;
    if not exists (select 1 from public.usuarios where id=p_tecnico_id and rol_codigo='TECNICO' and activo=true) then raise exception using errcode='22023', message='El técnico no está activo'; end if;
    select estado, tecnico_id into current_state, current_tech from public.tickets where id=p_ticket_id;
    if not found or current_state not in ('ABIERTO','EN_PROGRESO') then raise exception using errcode='P0002', message='El ticket no está disponible para asignar'; end if;
    if current_tech is not distinct from p_tecnico_id then raise exception using errcode='22023', message='El ticket ya está asignado a ese técnico'; end if;
    update public.tickets set tecnico_id=p_tecnico_id, estado=case when estado='ABIERTO' then 'EN_PROGRESO' else estado end, fecha_primera_atencion=coalesce(fecha_primera_atencion, now()) where id=p_ticket_id and estado in ('ABIERTO','EN_PROGRESO') and tecnico_id is distinct from p_tecnico_id returning * into assigned;
    if not found then raise exception using errcode='P0002', message='El ticket cambió antes de asignarse'; end if;
    return assigned;
end;
$$;

create or replace function public.cancelar_ticket_controlado(p_ticket_id uuid, p_motivo text)
returns public.tickets
language plpgsql security definer set search_path = public, pg_temp
as $$
declare actor_id uuid := auth.uid(); actor_role text; owner_id uuid; current_state text; current_tech uuid; cancelled public.tickets;
begin
    select rol_codigo into actor_role from public.usuarios where id=actor_id and activo=true;
    if actor_id is null or actor_role is null then raise exception using errcode='42501', message='Perfil activo requerido'; end if;
    if p_motivo is null or char_length(trim(p_motivo)) not between 3 and 1000 then raise exception using errcode='22023', message='El motivo debe tener entre 3 y 1000 caracteres'; end if;
    select solicitante_id, estado, tecnico_id into owner_id, current_state, current_tech from public.tickets where id=p_ticket_id;
    if not found then raise exception using errcode='P0002', message='El ticket no está disponible para cancelar'; end if;
    if actor_role='ADMIN' then
        if current_state not in ('ABIERTO','EN_PROGRESO') then raise exception using errcode='P0002', message='El ticket no está disponible para cancelar'; end if;
    elsif owner_id is distinct from actor_id or current_state <> 'ABIERTO' or current_tech is not null then
        raise exception using errcode='42501', message='No tienes permiso para cancelar este ticket';
    end if;
    perform set_config('app.ticket_history_detail', trim(p_motivo), true);
    update public.tickets set estado='CANCELADO', fecha_cancelacion=now(), motivo_cancelacion=trim(p_motivo) where id=p_ticket_id and estado in ('ABIERTO','EN_PROGRESO') returning * into cancelled;
    if not found then raise exception using errcode='P0002', message='El ticket cambió antes de cancelarse'; end if;
    return cancelled;
end;
$$;

revoke all on function public.asignar_ticket_controlado(uuid, uuid) from public, anon, authenticated;
revoke all on function public.cancelar_ticket_controlado(uuid, text) from public, anon, authenticated;
grant execute on function public.asignar_ticket_controlado(uuid, uuid) to authenticated;
grant execute on function public.cancelar_ticket_controlado(uuid, text) to authenticated;
