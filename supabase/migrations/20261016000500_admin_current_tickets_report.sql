create or replace function public.obtener_reporte_vigentes_admin(
    p_corte timestamptz,
    p_area_id uuid default null,
    p_tecnico_id uuid default null,
    p_sin_asignar boolean default false,
    p_prioridad text default null,
    p_estado text default null,
    p_page integer default 1,
    p_page_size integer default 10
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    total_rows integer;
    result jsonb;
begin
    if auth.uid() is null or not exists (select 1 from public.usuarios where id = auth.uid() and activo = true and rol_codigo = 'ADMIN') then
        raise exception using errcode = '42501', message = 'Solo un administrador activo puede consultar vigentes';
    end if;
    if p_corte is null or p_page < 1 or p_page_size not in (10, 5000) then raise exception using errcode = '22023', message = 'Parámetros de vigentes inválidos'; end if;
    if p_prioridad is not null and p_prioridad not in ('baja','media','alta') then raise exception using errcode = '22023', message = 'Prioridad inválida'; end if;
    if p_estado is not null and p_estado not in ('ABIERTO','EN_PROGRESO') then raise exception using errcode = '22023', message = 'Estado inválido'; end if;
    if p_sin_asignar and p_tecnico_id is not null then raise exception using errcode = '22023', message = 'Filtro de técnico ambiguo'; end if;

    with filtered as (
        select t.id, t.codigo, t.titulo, t.created_at, t.prioridad, t.estado,
               area.nombre as area, technician.nombre as tecnico,
               floor(extract(epoch from (p_corte - t.created_at)) / 3600)::integer as age_hours
        from public.tickets t
        left join public.areas area on area.id = t.area_id
        left join public.usuarios technician on technician.id = t.tecnico_id
        where t.estado in ('ABIERTO','EN_PROGRESO')
          and (p_area_id is null or t.area_id = p_area_id)
          and (p_tecnico_id is null or t.tecnico_id = p_tecnico_id)
          and (not p_sin_asignar or t.tecnico_id is null)
          and (p_prioridad is null or t.prioridad = p_prioridad)
          and (p_estado is null or t.estado = p_estado)
    )
    select count(*)::integer into total_rows from filtered;
    if total_rows > 5000 then raise exception using errcode = '54000', message = format('El reporte contiene %s registros; reduce los filtros', total_rows); end if;

    with filtered as (
        select t.id, t.codigo, t.titulo, t.created_at, t.prioridad, t.estado,
               area.nombre as area, technician.nombre as tecnico,
               floor(extract(epoch from (p_corte - t.created_at)) / 3600)::integer as age_hours
        from public.tickets t
        left join public.areas area on area.id = t.area_id
        left join public.usuarios technician on technician.id = t.tecnico_id
        where t.estado in ('ABIERTO','EN_PROGRESO')
          and (p_area_id is null or t.area_id = p_area_id)
          and (p_tecnico_id is null or t.tecnico_id = p_tecnico_id)
          and (not p_sin_asignar or t.tecnico_id is null)
          and (p_prioridad is null or t.prioridad = p_prioridad)
          and (p_estado is null or t.estado = p_estado)
    ),
    priority_counts as (
        select prioridad as label, count(*)::integer as count from filtered group by prioridad order by prioridad
    )
    select jsonb_build_object(
        'cutoff', p_corte,
        'filters', jsonb_build_object('area_id', p_area_id, 'tecnico_id', p_tecnico_id, 'sin_asignar', p_sin_asignar, 'prioridad', p_prioridad, 'estado', p_estado, 'timezone', 'America/Lima'),
        'total', total_rows, 'page', p_page, 'pageSize', p_page_size,
        'byPriority', coalesce((select jsonb_agg(to_jsonb(priority_counts)) from priority_counts), '[]'::jsonb),
        'details', coalesce((select jsonb_agg(to_jsonb(row) order by case row.prioridad when 'alta' then 0 when 'media' then 1 else 2 end, row.age_hours desc, row.id) from (select * from filtered order by case prioridad when 'alta' then 0 when 'media' then 1 else 2 end, age_hours desc, id limit p_page_size offset (p_page - 1) * p_page_size) row), '[]'::jsonb)
    ) into result;
    return result;
end;
$$;

revoke all on function public.obtener_reporte_vigentes_admin(timestamptz,uuid,uuid,boolean,text,text,integer,integer) from public, anon, authenticated;
grant execute on function public.obtener_reporte_vigentes_admin(timestamptz,uuid,uuid,boolean,text,text,integer,integer) to authenticated;
