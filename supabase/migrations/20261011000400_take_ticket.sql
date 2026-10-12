create or replace function public.tomar_ticket_controlado(p_ticket_id uuid)
returns public.tickets
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    actor_id uuid := auth.uid();
    actor_role text;
    taken_ticket public.tickets;
begin
    if actor_id is null then
        raise exception using errcode = '42501', message = 'Sesión requerida';
    end if;

    select u.rol_codigo
    into actor_role
    from public.usuarios u
    where u.id = actor_id
      and u.activo = true;

    if actor_role is null or actor_role <> 'TECNICO' then
        raise exception using errcode = '42501', message = 'Solo un técnico activo puede tomar tickets';
    end if;

    update public.tickets t
    set tecnico_id = actor_id,
        estado = 'EN_PROGRESO',
        fecha_primera_atencion = coalesce(t.fecha_primera_atencion, now())
    where t.id = p_ticket_id
      and t.estado = 'ABIERTO'
      and t.tecnico_id is null
    returning t.* into taken_ticket;

    if not found then
        raise exception using errcode = 'P0002', message = 'El ticket no está disponible para tomarlo';
    end if;

    return taken_ticket;
end;
$$;

revoke all on function public.tomar_ticket_controlado(uuid) from public, anon, authenticated;
grant execute on function public.tomar_ticket_controlado(uuid) to authenticated;
