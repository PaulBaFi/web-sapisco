# Prueba local del servicio de tickets

Esta etapa ejecuta únicamente una API mínima de salud. No incluye Supabase,
autenticación ni lógica de tickets.

## Imagen y contenedor

Una **imagen** es el paquete inmutable con el sistema base, dependencias y
aplicación. Un **contenedor** es una ejecución aislada de esa imagen.

El servicio usa el puerto `3001` y solo lo publica en `localhost`.

## Comandos PowerShell

Desde la raíz de `web-sapisco`:

```powershell
docker compose config
docker compose up --build -d
docker compose ps
docker compose logs -f tickets
docker compose down
```

Para consultar la respuesta de salud:

```powershell
Invoke-RestMethod http://localhost:3001/health
```

La respuesta esperada es:

```json
{"status":"ok","service":"tickets"}
```
