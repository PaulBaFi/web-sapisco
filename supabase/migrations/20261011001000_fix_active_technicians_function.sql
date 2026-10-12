create or replace function public.listar_tecnicos_activos()
returns table (id uuid, nombre text, area_id uuid)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    if auth.uid() is null or not exists (
        select 1 from public.usuarios u
        where u.id = auth.uid() and u.activo = true and u.rol_codigo = 'ADMIN'
    ) then
        raise exception using errcode = '42501', message = 'Solo un administrador activo puede consultar técnicos';
    end if;

    return query
    select u.id, u.nombre, u.area_id
    from public.usuarios u
    where u.rol_codigo = 'TECNICO'
      and u.activo = true
    order by u.nombre;
end;
$$;

revoke all on function public.listar_tecnicos_activos() from public, anon, authenticated;
grant execute on function public.listar_tecnicos_activos() to authenticated;
