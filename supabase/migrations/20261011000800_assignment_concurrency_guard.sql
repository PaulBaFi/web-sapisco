drop function if exists public.asignar_ticket_controlado(uuid, uuid);

create or replace function public.asignar_ticket_controlado(
    p_ticket_id uuid,
    p_tecnico_id uuid,
    p_tecnico_actual_id uuid default null
)
returns public.tickets
language plpgsql security definer set search_path = public, pg_temp
as $$
declare actor_id uuid := auth.uid(); actor_role text; assigned public.tickets;
begin
    select rol_codigo into actor_role from public.usuarios where id=actor_id and activo=true;
    if actor_id is null or actor_role <> 'ADMIN' then raise exception using errcode='42501', message='Solo un administrador puede asignar tickets'; end if;
    if not exists (select 1 from public.usuarios where id=p_tecnico_id and rol_codigo='TECNICO' and activo=true) then raise exception using errcode='22023', message='El técnico no está activo'; end if;
    if p_tecnico_actual_id is not distinct from p_tecnico_id then raise exception using errcode='22023', message='El ticket ya está asignado a ese técnico'; end if;
    update public.tickets set tecnico_id=p_tecnico_id, estado=case when estado='ABIERTO' then 'EN_PROGRESO' else estado end, fecha_primera_atencion=coalesce(fecha_primera_atencion, now()) where id=p_ticket_id and estado in ('ABIERTO','EN_PROGRESO') and tecnico_id is not distinct from p_tecnico_actual_id returning * into assigned;
    if not found then raise exception using errcode='P0002', message='El ticket cambió antes de asignarse'; end if;
    return assigned;
end;
$$;

revoke all on function public.asignar_ticket_controlado(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.asignar_ticket_controlado(uuid, uuid, uuid) to authenticated;
