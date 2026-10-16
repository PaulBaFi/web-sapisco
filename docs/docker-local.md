# Operación local de las APIs

Compose ejecuta tickets y reports localmente. Los `.env.local` de los servicios
son configuración local y no deben copiarse a Git.

## Imagen y contenedor

Una **imagen** es el paquete inmutable con el sistema base, dependencias y
aplicación. Un **contenedor** es una ejecución aislada de esa imagen.

El servicio usa el puerto `3001` y solo lo publica en `localhost`.

## Comandos PowerShell con pnpm

Desde la raíz de `web-sapisco`:

```powershell
docker compose config
pnpm --version
docker compose up --build -d tickets reports
docker compose ps
docker compose logs --tail=100 tickets reports
docker compose down
```

Para consultar la respuesta de salud:

```powershell
Invoke-RestMethod http://localhost:3001/health
Invoke-RestMethod http://localhost:3002/health
```

La respuesta esperada es:

```json
{"status":"ok","service":"tickets"}

Para reconstruir y recrear únicamente reports después de cambiar su código:

```powershell
docker compose build reports
docker compose up -d --force-recreate reports
docker compose ps reports
docker compose logs --tail=100 reports
```

Modificar código no actualiza un contenedor existente hasta reconstruirlo y
recrearlo. Estos comandos conservan el `env_file` habitual y no reinician
tickets.

## Entornos

- Web local: Astro fuera de Docker, normalmente en `127.0.0.1:4321`.
- APIs locales: tickets `3001`, reports `3002`.
- Supabase remoto: destino de los `.env.local` habituales.
- Supabase Recovery: puertos `55420–55424`, reservado para pruebas aisladas.
```
