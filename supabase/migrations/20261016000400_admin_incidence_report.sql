create or replace function public.obtener_reporte_incidencias_admin(
    p_desde date,
    p_hasta date,
    p_area_id uuid default null,
    p_estado text default null,
    p_categoria_id uuid default null,
    p_prioridad text default null,
    p_page integer default 1,
    p_page_size integer default 10
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    from_utc timestamptz := (p_desde::timestamp at time zone 'America/Lima');
    until_utc timestamptz := ((p_hasta + 1)::timestamp at time zone 'America/Lima');
    total_rows integer;
    result jsonb;
begin
    if auth.uid() is null or not exists (select 1 from public.usuarios where id = auth.uid() and activo = true and rol_codigo = 'ADMIN') then
        raise exception using errcode = '42501', message = 'Solo un administrador activo puede consultar incidencias';
    end if;
    if p_desde is null or p_hasta is null or p_desde > p_hasta then raise exception using errcode = '22023', message = 'Fechas de creación inválidas'; end if;
    if p_estado is not null and p_estado not in ('ABIERTO','EN_PROGRESO','RESUELTO','CERRADO','CANCELADO') then raise exception using errcode = '22023', message = 'Estado inválido'; end if;
    if p_prioridad is not null and p_prioridad not in ('baja','media','alta') then raise exception using errcode = '22023', message = 'Prioridad inválida'; end if;
    if p_page < 1 or p_page_size not in (10, 5000) then raise exception using errcode = '22023', message = 'Paginación inválida'; end if;

    with filtered as (
        select t.id, t.codigo, t.titulo, t.created_at, t.prioridad, t.estado,
               requester.nombre as solicitante, area.nombre as area,
               category.nombre as categoria, technician.nombre as tecnico
        from public.tickets t
        join public.usuarios requester on requester.id = t.solicitante_id
        left join public.areas area on area.id = t.area_id
        left join public.categorias category on category.id = t.categoria_id
        left join public.usuarios technician on technician.id = t.tecnico_id
        where t.created_at >= from_utc and t.created_at < until_utc
          and (p_area_id is null or t.area_id = p_area_id)
          and (p_estado is null or t.estado = p_estado)
          and (p_categoria_id is null or t.categoria_id = p_categoria_id)
          and (p_prioridad is null or t.prioridad = p_prioridad)
    )
    select count(*)::integer into total_rows from filtered;
    if total_rows > 5000 then raise exception using errcode = '54000', message = format('El reporte contiene %s registros; reduce el periodo o los filtros', total_rows); end if;

    with filtered as (
        select t.id, t.codigo, t.titulo, t.created_at, t.prioridad, t.estado,
               requester.nombre as solicitante, area.nombre as area,
               category.nombre as categoria, technician.nombre as tecnico
        from public.tickets t
        join public.usuarios requester on requester.id = t.solicitante_id
        left join public.areas area on area.id = t.area_id
        left join public.categorias category on category.id = t.categoria_id
        left join public.usuarios technician on technician.id = t.tecnico_id
        where t.created_at >= from_utc and t.created_at < until_utc
          and (p_area_id is null or t.area_id = p_area_id)
          and (p_estado is null or t.estado = p_estado)
          and (p_categoria_id is null or t.categoria_id = p_categoria_id)
          and (p_prioridad is null or t.prioridad = p_prioridad)
    )
    select jsonb_build_object(
        'filters', jsonb_build_object('desde', p_desde, 'hasta', p_hasta, 'area_id', p_area_id, 'estado', p_estado, 'categoria_id', p_categoria_id, 'prioridad', p_prioridad, 'timezone', 'America/Lima'),
        'total', total_rows,
        'page', p_page,
        'pageSize', p_page_size,
        'details', coalesce((select jsonb_agg(to_jsonb(row) order by row.created_at desc, row.id desc) from (select * from filtered order by created_at desc, id desc limit p_page_size offset (p_page - 1) * p_page_size) row), '[]'::jsonb)
    ) into result;
    return result;
end;
$$;

revoke all on function public.obtener_reporte_incidencias_admin(date,date,uuid,text,uuid,text,integer,integer) from public, anon, authenticated;
grant execute on function public.obtener_reporte_incidencias_admin(date,date,uuid,text,uuid,text,integer,integer) to authenticated;
