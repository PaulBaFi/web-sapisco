create or replace function public.obtener_reportes_admin(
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
        raise exception using errcode = '42501', message = 'Solo un administrador activo puede consultar reportes';
    end if;
    if p_desde is not null and p_hasta is not null and p_desde > p_hasta then
        raise exception using errcode = '22023', message = 'Rango de fechas inválido';
    end if;

    from_utc := case when p_desde is null then null else (p_desde::timestamp at time zone 'America/Lima') end;
    until_utc := case when p_hasta is null then null else ((p_hasta + 1)::timestamp at time zone 'America/Lima') end;

    with filtered as (
        select t.*, c.nombre as categoria_nombre
        from public.tickets t
        left join public.categorias c on c.id = t.categoria_id
        where (from_utc is null or t.created_at >= from_utc)
          and (until_utc is null or t.created_at < until_utc)
          and (p_area_id is null or t.area_id = p_area_id)
    ),
    status_counts as (
        select estado, count(*)::integer as cantidad from filtered group by estado order by estado
    ),
    category_counts as (
        select categoria_nombre as categoria, count(*)::integer as cantidad from filtered group by categoria_nombre order by categoria_nombre
    ),
    priority_counts as (
        select prioridad, count(*)::integer as cantidad from filtered group by prioridad order by prioridad
    ),
    attention as (
        select round(avg((extract(epoch from (fecha_primera_atencion - created_at)) / 60)::numeric), 2) as promedio_minutos, count(*)::integer as casos
        from filtered where fecha_primera_atencion is not null and fecha_primera_atencion >= created_at
    ),
    resolution as (
        select round(avg((extract(epoch from (fecha_resolucion - created_at)) / 60)::numeric), 2) as promedio_minutos, count(*)::integer as casos
        from filtered where estado in ('RESUELTO','CERRADO') and resolucion is not null and fecha_resolucion is not null and fecha_resolucion >= created_at
    )
    select jsonb_build_object(
        'filters', jsonb_build_object('desde', p_desde, 'hasta', p_hasta, 'area_id', p_area_id, 'timezone', 'America/Lima'),
        'countsByStatus', coalesce((select jsonb_agg(to_jsonb(status_counts)) from status_counts), '[]'::jsonb),
        'byCategory', coalesce((select jsonb_agg(to_jsonb(category_counts)) from category_counts), '[]'::jsonb),
        'byPriority', coalesce((select jsonb_agg(to_jsonb(priority_counts)) from priority_counts), '[]'::jsonb),
        'averages', jsonb_build_object(
            'firstAttention', (select jsonb_build_object('averageMinutes', promedio_minutos, 'cases', casos, 'unit', 'minutos') from attention),
            'resolution', (select jsonb_build_object('averageMinutes', promedio_minutos, 'cases', casos, 'unit', 'minutos') from resolution)
        )
    ) into result;
    return result;
end;
$$;

revoke all on function public.obtener_reportes_admin(date, date, uuid) from public, anon, authenticated;
grant execute on function public.obtener_reportes_admin(date, date, uuid) to authenticated;
