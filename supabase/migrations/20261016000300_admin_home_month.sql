create or replace function public.obtener_inicio_admin(
    p_desde date,
    p_hasta date
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    from_utc timestamptz := (p_desde::timestamp at time zone 'America/Lima');
    until_utc timestamptz := ((p_hasta + 1)::timestamp at time zone 'America/Lima');
    result jsonb;
begin
    if auth.uid() is null or not exists (
        select 1 from public.usuarios u
        where u.id = auth.uid() and u.activo = true and u.rol_codigo = 'ADMIN'
    ) then
        raise exception using errcode = '42501', message = 'Solo un administrador activo puede consultar el inicio';
    end if;
    if p_desde > p_hasta then
        raise exception using errcode = '22023', message = 'Rango de fechas inválido';
    end if;

    with resolution_events as (
        select h.ticket_id, h.actor_id, h.created_at,
               row_number() over (partition by h.ticket_id order by h.created_at desc, h.id desc) as position
        from public.historial_ticket h
        where h.evento = 'ESTADO'
          and h.estado_nuevo = 'RESUELTO'
          and h.created_at >= from_utc and h.created_at < until_utc
    ),
    monthly_resolutions as (
        select r.ticket_id, r.actor_id, r.created_at, u.nombre as actor_nombre
        from resolution_events r
        left join public.usuarios u on u.id = r.actor_id
        where r.position = 1
    ),
    cancellation_events as (
        select distinct on (h.ticket_id) h.ticket_id, h.actor_id, h.created_at
        from public.historial_ticket h
        where h.evento = 'ESTADO'
          and h.estado_nuevo = 'CANCELADO'
          and h.created_at >= from_utc and h.created_at < until_utc
        order by h.ticket_id, h.created_at desc, h.id desc
    ),
    created_month as (
        select t.* from public.tickets t where t.created_at >= from_utc and t.created_at < until_utc
    ),
    first_attention as (
        select round(avg(extract(epoch from (fecha_primera_atencion - created_at)) / 60)::numeric, 2) as average_minutes,
               count(*)::integer as cases
        from public.tickets
        where fecha_primera_atencion >= from_utc and fecha_primera_atencion < until_utc
          and fecha_primera_atencion >= created_at
    ),
    daily as (
        select day::date as day,
               (select count(*)::integer from public.tickets t where (t.created_at at time zone 'America/Lima')::date = day::date) as created,
               (select count(*)::integer from monthly_resolutions r where (r.created_at at time zone 'America/Lima')::date = day::date) as resolved
        from generate_series(p_desde, p_hasta, interval '1 day') day
    ),
    state_counts as (
        select estado, count(*)::integer as count from created_month group by estado order by estado
    ),
    resolver_counts as (
        select coalesce(actor_nombre, 'Sin responsable') as technician, count(*)::integer as count
        from monthly_resolutions group by coalesce(actor_nombre, 'Sin responsable')
        order by count(*) desc, technician limit 5
    )
    select jsonb_build_object(
        'period', jsonb_build_object('desde', p_desde, 'hasta', p_hasta, 'timezone', 'America/Lima'),
        'kpis', jsonb_build_object(
            'created', (select count(*)::integer from created_month),
            'resolved', (select count(*)::integer from monthly_resolutions),
            'cancelled', (select count(*)::integer from cancellation_events),
            'currentPending', (select count(*)::integer from public.tickets where estado in ('ABIERTO','EN_PROGRESO')),
            'firstAttention', (select jsonb_build_object('averageMinutes', average_minutes, 'cases', cases, 'unit', 'minutos') from first_attention)
        ),
        'stateDistribution', coalesce((select jsonb_agg(to_jsonb(state_counts)) from state_counts), '[]'::jsonb),
        'topResolvers', coalesce((select jsonb_agg(to_jsonb(resolver_counts)) from resolver_counts), '[]'::jsonb),
        'daily', coalesce((select jsonb_agg(jsonb_build_object('date', day, 'created', created, 'resolved', resolved) order by day) from daily), '[]'::jsonb)
    ) into result;
    return result;
end;
$$;

revoke all on function public.obtener_inicio_admin(date, date) from public, anon, authenticated;
grant execute on function public.obtener_inicio_admin(date, date) to authenticated;
