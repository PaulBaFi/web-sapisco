drop function if exists public.obtener_reporte_admin_detalle(date, date, uuid, uuid, text, uuid, integer);

create or replace function public.obtener_reporte_admin_detalle(
    p_desde date default null,
    p_hasta date default null,
    p_area_id uuid default null,
    p_categoria_id uuid default null,
    p_prioridad text default null,
    p_tecnico_id uuid default null,
    p_tipo text default 'incidencias',
    p_limite integer default 5000
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    from_utc timestamptz;
    until_utc timestamptz;
    total_details integer;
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
    if p_prioridad is not null and p_prioridad not in ('baja', 'media', 'alta') then
        raise exception using errcode = '22023', message = 'Prioridad inválida';
    end if;
    if p_tipo not in ('incidencias', 'atencion', 'carga', 'distribucion') then
        raise exception using errcode = '22023', message = 'Tipo de reporte inválido';
    end if;
    if p_limite is null or p_limite < 1 or p_limite > 5000 then
        raise exception using errcode = '22023', message = 'Límite de exportación inválido';
    end if;

    from_utc := case when p_desde is null then null else (p_desde::timestamp at time zone 'America/Lima') end;
    until_utc := case when p_hasta is null then null else ((p_hasta + 1)::timestamp at time zone 'America/Lima') end;

    with base as (
        select t.*, a.nombre as area_nombre, c.nombre as categoria_nombre, u.nombre as tecnico_nombre
        from public.tickets t
        left join public.areas a on a.id = t.area_id
        left join public.categorias c on c.id = t.categoria_id
        left join public.usuarios u on u.id = t.tecnico_id
        where (p_area_id is null or t.area_id = p_area_id)
          and (p_categoria_id is null or t.categoria_id = p_categoria_id)
          and (p_prioridad is null or t.prioridad = p_prioridad)
          and (p_tecnico_id is null or t.tecnico_id = p_tecnico_id)
    )
    select count(*)::integer into total_details
    from base
    where case when p_tipo = 'carga' then estado in ('ABIERTO', 'EN_PROGRESO')
               else (from_utc is null or created_at >= from_utc) and (until_utc is null or created_at < until_utc)
          end;

    if total_details > p_limite then
        raise exception using errcode = '54000', message = format('El reporte contiene %s registros; reduce el periodo o los filtros (límite %s)', total_details, p_limite);
    end if;

    with base as (
        select t.*, a.nombre as area_nombre, c.nombre as categoria_nombre, u.nombre as tecnico_nombre
        from public.tickets t
        left join public.areas a on a.id = t.area_id
        left join public.categorias c on c.id = t.categoria_id
        left join public.usuarios u on u.id = t.tecnico_id
        where (p_area_id is null or t.area_id = p_area_id)
          and (p_categoria_id is null or t.categoria_id = p_categoria_id)
          and (p_prioridad is null or t.prioridad = p_prioridad)
          and (p_tecnico_id is null or t.tecnico_id = p_tecnico_id)
    ),
    current_pending as (
        select * from base where estado in ('ABIERTO', 'EN_PROGRESO')
    ),
    activity as (
        select * from base where (from_utc is null or created_at >= from_utc) and (until_utc is null or created_at < until_utc)
    ),
    created_weeks as (
        select date_trunc('week', created_at at time zone 'America/Lima')::date as week, count(*)::integer as created from activity group by 1
    ),
    resolved_weeks as (
        select date_trunc('week', fecha_resolucion at time zone 'America/Lima')::date as week, count(*)::integer as resolved
        from base where fecha_resolucion is not null and (from_utc is null or fecha_resolucion >= from_utc) and (until_utc is null or fecha_resolucion < until_utc) group by 1
    ),
    weeks as (select week from created_weeks union select week from resolved_weeks),
    technical as (
        select coalesce(tecnico_nombre, 'Sin asignar') as technician,
               count(*) filter (where estado in ('ABIERTO','EN_PROGRESO'))::integer as pending,
               count(*) filter (where fecha_resolucion is not null and (from_utc is null or fecha_resolucion >= from_utc) and (until_utc is null or fecha_resolucion < until_utc))::integer as resolved,
               round(avg(extract(epoch from (fecha_primera_atencion - created_at)) / 60) filter (where fecha_primera_atencion is not null and fecha_primera_atencion >= created_at)::numeric, 2) as first_attention_minutes,
               count(*) filter (where fecha_primera_atencion is not null and fecha_primera_atencion >= created_at)::integer as first_attention_cases
        from base group by coalesce(tecnico_nombre, 'Sin asignar') order by pending desc, technician
    ),
    area_counts as (
        select area_nombre as label, count(*)::integer as count from activity group by area_nombre order by count(*) desc
    ),
    category_counts as (
        select categoria_nombre as label, count(*)::integer as count from activity group by categoria_nombre order by count(*) desc
    )
    select jsonb_build_object(
        'filters', jsonb_build_object('tipo', p_tipo, 'desde', p_desde, 'hasta', p_hasta, 'area_id', p_area_id, 'categoria_id', p_categoria_id, 'prioridad', p_prioridad, 'tecnico_id', p_tecnico_id, 'timezone', 'America/Lima'),
        'limit', jsonb_build_object('maxRows', p_limite, 'total', total_details, 'returned', total_details, 'truncated', false),
        'executive', jsonb_build_object(
            'created', (select count(*)::integer from base where created_at >= coalesce(from_utc, '-infinity'::timestamptz) and created_at < coalesce(until_utc, 'infinity'::timestamptz)),
            'resolved', (select count(*)::integer from base where fecha_resolucion is not null and (from_utc is null or fecha_resolucion >= from_utc) and (until_utc is null or fecha_resolucion < until_utc)),
            'closed', (select count(*)::integer from base where fecha_cierre is not null and (from_utc is null or fecha_cierre >= from_utc) and (until_utc is null or fecha_cierre < until_utc)),
            'cancelled', (select count(*)::integer from base where fecha_cancelacion is not null and (from_utc is null or fecha_cancelacion >= from_utc) and (until_utc is null or fecha_cancelacion < until_utc)),
            'pendingCurrent', (select count(*)::integer from current_pending),
            'unassignedCurrent', (select count(*)::integer from current_pending where tecnico_id is null)
        ),
        'kpis', jsonb_build_object(
            'firstAttention', (select jsonb_build_object('averageMinutes', round(avg(extract(epoch from (fecha_primera_atencion - created_at)) / 60)::numeric, 2), 'cases', count(*)::integer, 'unit', 'minutos') from activity where fecha_primera_atencion is not null and fecha_primera_atencion >= created_at),
            'resolution', (select jsonb_build_object('averageMinutes', round(avg(extract(epoch from (fecha_resolucion - created_at)) / 60)::numeric, 2), 'cases', count(*)::integer, 'unit', 'minutos') from activity where estado in ('RESUELTO','CERRADO') and fecha_resolucion is not null and fecha_resolucion >= created_at)
        ),
        'activity', jsonb_build_object(
            'createdResolvedByWeek', coalesce((select jsonb_agg(jsonb_build_object('week', w.week, 'created', coalesce(c.created,0), 'resolved', coalesce(r.resolved,0)) order by w.week) from weeks w left join created_weeks c on c.week=w.week left join resolved_weeks r on r.week=w.week), '[]'::jsonb),
            'byArea', coalesce((select jsonb_agg(to_jsonb(area_counts)) from area_counts), '[]'::jsonb),
            'byCategory', coalesce((select jsonb_agg(to_jsonb(category_counts)) from category_counts), '[]'::jsonb)
        ),
        'technicians', coalesce((select jsonb_agg(to_jsonb(technical)) from technical), '[]'::jsonb),
        'details', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'codigo', codigo, 'createdAt', created_at, 'firstAttentionAt', fecha_primera_atencion, 'resolvedAt', fecha_resolucion, 'area', area_nombre, 'category', categoria_nombre, 'priority', prioridad, 'status', estado, 'technician', coalesce(tecnico_nombre, 'Sin asignar')) order by created_at desc) from base where case when p_tipo = 'carga' then estado in ('ABIERTO', 'EN_PROGRESO') else (from_utc is null or created_at >= from_utc) and (until_utc is null or created_at < until_utc) end), '[]'::jsonb)
    ) into result;
    return result;
end;
$$;

revoke all on function public.obtener_reporte_admin_detalle(date, date, uuid, uuid, text, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.obtener_reporte_admin_detalle(date, date, uuid, uuid, text, uuid, text, integer) to authenticated;
