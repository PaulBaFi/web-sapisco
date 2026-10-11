insert into public.roles (codigo, nombre) values
    ('SOLICITANTE', 'Solicitante'),
    ('TECNICO', 'Técnico'),
    ('ADMIN', 'Administrador')
on conflict (codigo) do update set nombre = excluded.nombre;

insert into public.areas (nombre) values
    ('Administración'),
    ('Operaciones'),
    ('Logística'),
    ('Recursos Humanos'),
    ('Tecnología')
on conflict (nombre) do nothing;

insert into public.categorias (nombre) values
    ('PC/Laptop'),
    ('Impresora'),
    ('Conectividad'),
    ('Sistemas'),
    ('Otros')
on conflict (nombre) do nothing;
