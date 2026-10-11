create schema if not exists app;

revoke all on schema app from public;
grant usage on schema app to authenticated;

create or replace function app.usuario_activo()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select exists (
        select 1
        from public.usuarios
        where id = auth.uid()
          and activo = true
    );
$$;

create or replace function app.rol_actual()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select u.rol_codigo
    from public.usuarios u
    where u.id = auth.uid()
      and u.activo = true;
$$;

create or replace function app.puede_ver_ticket(ticket_uuid uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select exists (
        select 1
        from public.tickets t
        where t.id = ticket_uuid
          and app.usuario_activo()
          and (
              app.rol_actual() = 'ADMIN'
              or t.solicitante_id = auth.uid()
              or (
                  app.rol_actual() = 'TECNICO'
                  and (
                      t.tecnico_id = auth.uid()
                      or (t.estado = 'ABIERTO' and t.tecnico_id is null)
                  )
              )
          )
    );
$$;

revoke all on function app.usuario_activo() from public;
revoke all on function app.rol_actual() from public;
revoke all on function app.puede_ver_ticket(uuid) from public;
grant execute on function app.usuario_activo() to authenticated;
grant execute on function app.rol_actual() to authenticated;
grant execute on function app.puede_ver_ticket(uuid) to authenticated;

alter table public.roles enable row level security;
alter table public.areas enable row level security;
alter table public.usuarios enable row level security;
alter table public.categorias enable row level security;
alter table public.tickets enable row level security;
alter table public.historial_ticket enable row level security;

alter table public.roles force row level security;
alter table public.areas force row level security;
alter table public.usuarios force row level security;
alter table public.categorias force row level security;
alter table public.tickets force row level security;
alter table public.historial_ticket force row level security;

revoke all on public.roles, public.areas, public.usuarios, public.categorias, public.tickets, public.historial_ticket from anon;
revoke all on public.roles, public.areas, public.usuarios, public.categorias, public.tickets, public.historial_ticket from authenticated;
grant select on public.roles, public.areas, public.usuarios, public.categorias, public.tickets, public.historial_ticket to authenticated;

create policy roles_select_authenticated
on public.roles for select to authenticated
using (app.usuario_activo());

create policy areas_select_authenticated
on public.areas for select to authenticated
using (app.usuario_activo() and activo = true);

create policy usuarios_select_own_profile
on public.usuarios for select to authenticated
using (id = auth.uid());

create policy categorias_select_authenticated
on public.categorias for select to authenticated
using (app.usuario_activo() and activo = true);

create policy tickets_select_authorized
on public.tickets for select to authenticated
using (app.puede_ver_ticket(id));

create policy historial_select_authorized
on public.historial_ticket for select to authenticated
using (app.puede_ver_ticket(ticket_id));
