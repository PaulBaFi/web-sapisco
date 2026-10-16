create or replace function public.obtener_dashboard_admin(
    p_desde date default null,
    p_hasta date default null,
    p_area_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    from_utc timestamptz;
    until_utc timestamptz;
    result jsonb;
begin
    if auth.uid() is null or not exists (
        select 1 from public.usuarios u
        where u.id = auth.uid() and u.activo = true and u.rol_codigo = 'ADMIN'
    ) then
        raise exception using errcode = '42501', message = 'Solo un administrador activo puede consultar el dashboard';
    end if;
    if p_desde is not null and p_hasta is not null and p_desde > p_hasta then
        raise exception using errcode = '22023', message = 'Rango de fechas inválido';
    end if;

    from_utc := case when p_desde is null then null else (p_desde::timestamp at time zone 'America/Lima') end;
    until_utc := case when p_hasta is null then null else ((p_hasta + 1)::timestamp at time zone 'America/Lima') end;

    with current_pending as (
        select t.*
        from public.tickets t
        where t.estado in ('ABIERTO', 'EN_PROGRESO')
          and (p_area_id is null or t.area_id = p_area_id)
    ),
    activity as (
        select t.*, a.nombre as area_nombre, c.nombre as categoria_nombre
        from public.tickets t
        left join public.areas a on a.id = t.area_id
        left join public.categorias c on c.id = t.categoria_id
        where (from_utc is null or t.created_at >= from_utc)
          and (until_utc is null or t.created_at < until_utc)
          and (p_area_id is null or t.area_id = p_area_id)
    ),
    first_attention as (
        select round(avg(extract(epoch from (fecha_primera_atencion - created_at)) / 60)::numeric, 2) as average_minutes,
               count(*)::integer as cases
        from activity
        where fecha_primera_atencion is not null and fecha_primera_atencion >= created_at
    ),
    resolution as (
        select round(avg(extract(epoch from (fecha_resolucion - created_at)) / 60)::numeric, 2) as average_minutes,
               count(*)::integer as cases
        from activity
        where estado in ('RESUELTO', 'CERRADO')
          and fecha_resolucion is not null
          and fecha_resolucion >= created_at
    ),
    created_weeks as (
        select date_trunc('week', created_at at time zone 'America/Lima')::date as week, count(*)::integer as created
        from activity group by 1
    ),
    resolved_weeks as (
        select date_trunc('week', fecha_resolucion at time zone 'America/Lima')::date as week, count(*)::integer as resolved
        from activity
        where estado in ('RESUELTO', 'CERRADO') and fecha_resolucion is not null
        group by 1
    ),
    weeks as (
        select week from created_weeks union select week from resolved_weeks
    ),
    week_series as (
        select coalesce(jsonb_agg(jsonb_build_object(
            'week', w.week,
            'created', coalesce(c.created, 0),
            'resolved', coalesce(r.resolved, 0)
        ) order by w.week), '[]'::jsonb) as value
        from weeks w
        left join created_weeks c on c.week = w.week
        left join resolved_weeks r on r.week = w.week
    ),
    area_counts as (
        select area_nombre as label, count(*)::integer as count
        from activity group by area_nombre order by count(*) desc, area_nombre
    ),
    category_counts as (
        select categoria_nombre as label, count(*)::integer as count
        from activity group by categoria_nombre order by count(*) desc, categoria_nombre
    ),
    technician_load as (
        select coalesce(u.nombre, 'Sin asignar') as technician, count(*)::integer as count
        from current_pending p
        left join public.usuarios u on u.id = p.tecnico_id
        group by coalesce(u.nombre, 'Sin asignar')
        order by count(*) desc, technician
    ),
    attention_queue as (
        select coalesce(jsonb_agg(jsonb_build_object(
            'id', q.id,
            'codigo', q.codigo,
            'titulo', q.titulo,
            'prioridad', q.prioridad,
            'estado', q.estado,
            'createdAt', q.created_at,
            'area', q.area_nombre,
            'technician', coalesce(q.tecnico_nombre, 'Sin asignar')
        ) order by case q.prioridad when 'alta' then 0 when 'media' then 1 else 2 end, q.tecnico_id nulls first, q.created_at), '[]'::jsonb) as value
        from (
            select p.*, a.nombre as area_nombre, u.nombre as tecnico_nombre
            from current_pending p
            left join public.areas a on a.id = p.area_id
            left join public.usuarios u on u.id = p.tecnico_id
            order by case p.prioridad when 'alta' then 0 when 'media' then 1 else 2 end, p.tecnico_id nulls first, p.created_at
            limit 25
        ) q
    )
    select jsonb_build_object(
        'filters', jsonb_build_object('desde', p_desde, 'hasta', p_hasta, 'area_id', p_area_id, 'timezone', 'America/Lima'),
        'kpis', jsonb_build_object(
            'pending', (select count(*)::integer from current_pending),
            'unassigned', (select count(*)::integer from current_pending where tecnico_id is null),
            'oldestPending', (select jsonb_build_object(
                'ageMinutes', case when min(created_at) is null then null else round(extract(epoch from (now() - min(created_at))) / 60)::integer end,
                'createdAt', min(created_at)
            ) from current_pending),
            'firstAttention', (select jsonb_build_object('averageMinutes', average_minutes, 'cases', cases, 'unit', 'minutos') from first_attention),
            'resolution', (select jsonb_build_object('averageMinutes', average_minutes, 'cases', cases, 'unit', 'minutos') from resolution)
        ),
        'activity', jsonb_build_object(
            'createdResolvedByWeek', (select value from week_series),
            'byArea', coalesce((select jsonb_agg(to_jsonb(area_counts)) from area_counts), '[]'::jsonb),
            'byCategory', coalesce((select jsonb_agg(to_jsonb(category_counts)) from category_counts), '[]'::jsonb)
        ),
        'pendingByTechnician', coalesce((select jsonb_agg(to_jsonb(technician_load)) from technician_load), '[]'::jsonb),
        'attentionQueue', (select value from attention_queue)
    ) into result;
    return result;
end;
$$;

revoke all on function public.obtener_dashboard_admin(date, date, uuid) from public, anon, authenticated;
grant execute on function public.obtener_dashboard_admin(date, date, uuid) to authenticated;
