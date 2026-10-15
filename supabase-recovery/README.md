# Entorno aislado de recuperación

Este proyecto Supabase local se usa únicamente para restaurar y validar dumps
de negocio. No contiene `migrations/` ni `seed.sql`; su configuración desactiva
ambos mecanismos para que `npx supabase start` no aplique automáticamente el
prototipo principal.

Puertos reservados:

- API: `55421`
- PostgreSQL: `55422`
- Shadow database: `55420`
- Studio: `55423`
- SMTP local: `55424`

El script `scripts/supabase-restore-local.ps1` comprueba que estos puertos
estén libres antes de iniciar el entorno y solo conecta a PostgreSQL en
`127.0.0.1:55422`.
