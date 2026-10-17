# Dashboard y reportes ADMIN

## 1. Inicio ADMIN mensual

El Inicio ADMIN obtiene sus datos exclusivamente de:

- `GET /reports/admin-home` en `services/reports/src/server.ts`.
- `public.obtener_inicio_admin(date,date)` en
  `supabase/migrations/20261016000300_admin_home_month.sql`.

`/reports/admin-dashboard` y `obtener_dashboard_admin` pertenecen a una
versión anterior y no son fuentes del Inicio actual.

El periodo se calcula en servidor desde el primer día del mes calendario hasta
el momento de consulta, interpretado en `America/Lima`. No hay filtros de área
ni selectores de periodo en Inicio.

### KPIs actuales

1. **Creados:** tickets cuyo `created_at` cae dentro del mes.
2. **Resueltos:** tickets distintos con un evento histórico `ESTADO →
   RESUELTO` dentro del mes; se usa la última resolución mensual de cada
   ticket.
3. **Cancelados:** tickets distintos con el último evento histórico
   `ESTADO → CANCELADO` dentro del mes.
4. **Vigentes — Al momento:** tickets cuyo estado actual es `ABIERTO` o
   `EN_PROGRESO`, sin importar cuándo fueron creados.
5. **Promedio de primera atención:** `fecha_primera_atencion - created_at`
   cuando la primera atención ocurre dentro del mes y ambas fechas son
   válidas. Se muestran minutos y cantidad de casos; sin casos se muestra
   `Sin datos`. Mide inicio de atención por toma/asignación, no respuesta a un
   mensaje.

La reapertura conserva el evento histórico anterior, aunque la función de
reapertura limpie `fecha_resolucion` del estado actual. Por eso el KPI de
resueltos usa el historial y no el campo vigente de la tabla. No se usa
`updated_at` como sustituto y no se excluyen títulos que parezcan pruebas,
porque no existe una marca fiable para identificarlos.

### Gráficos actuales

- **Top 5 responsables de resolución:** nombres del actor del evento histórico
  de resolución y cantidad de tickets distintos; máximo cinco, ordenados
  descendentemente. No representa productividad ni considera por sí solo la
  complejidad de los casos.
- **Estado actual de tickets creados en el mes:** dona con `ABIERTO`,
  `EN_PROGRESO`, `RESUELTO`, `CERRADO` y `CANCELADO`. La leyenda puede mostrar
  cantidad y porcentaje respecto del total creado en el mes.
- **Evolución diaria de tickets:** series de creados por `created_at` y
  resueltos por la última resolución histórica mensual. Incluye días con cero;
  una resolución puede corresponder a un ticket creado antes del mes. Es
  actividad observada, no una predicción, ahorro ni tendencia empresarial.

Los gráficos se renderizan en `src/components/reports/AdminHomeCharts.tsx` con
Recharts y se hidratan solo para ADMIN. Incluyen tooltips y alternativa textual
accesible.

## 2. Reporte Incidencias

Fuente: `GET /reports/admin-incidencias` y
`public.obtener_reporte_incidencias_admin`.

- Fechas obligatorias de creación, con día final completo en `America/Lima`.
- Filtros opcionales: área, estado, categoría y prioridad.
- Orden: `created_at` descendente y luego ID.
- Paginación server-side de 10 filas; el total procede del agregado completo.
- Columnas: código, título, creación, solicitante, área, categoría, prioridad,
  estado actual y técnico actual.
- Exportaciones: `/reports/admin-incidencias.xlsx` y `.pdf`, con todos los
  registros autorizados hasta 5000. Si se supera el límite, se rechaza y se
  solicitan filtros adicionales.

## 3. Reporte Vigentes

Fuente: `GET /reports/admin-vigentes` y
`public.obtener_reporte_vigentes_admin`.

- No requiere fechas de creación.
- Fecha de corte generada por el servidor y conservada en la vista y
  exportaciones; no es un snapshot persistente.
- Filtros opcionales: área, técnico, `Sin asignar`, prioridad y estado
  `ABIERTO`/`EN_PROGRESO`.
- Orden: prioridad alta, media, baja; luego antigüedad descendente y después
  ID.
- Columnas: código, título, creación, área, prioridad, estado, técnico y
  antigüedad en horas.
- Paginación server-side de 10 filas y gráfico de cantidad por prioridad sobre
  todo el conjunto filtrado.
- Exportaciones: `/reports/admin-vigentes.xlsx` y `.pdf`, con todas las filas
  autorizadas hasta 5000 y el mismo corte temporal.

## 4. Exportaciones y formato corporativo

La ruta web `/dashboard/reportes/export` autentica al usuario ADMIN y reenvía
la petición al endpoint de Reports sin exponer el token al navegador.

Excel y PDF usan `services/reports/src/admin-report.ts`:

- Logo real: `services/reports/assets/logo.png`, copiado por ambos Dockerfiles.
- Encabezado con SACOS PISCO S.A.C., “Gestión de incidencias TI”, título,
  periodo/corte, filtros, generación y total.
- Paleta blanca, gris carbón, gris claro y naranja; tabla horizontal con
  encabezados repetidos, filas alternadas, fechas/números tipados y autofiltro
  en Excel.
- PDF A4 horizontal, tabla paginada, encabezados repetidos, pie con número de
  página y textos ajustados para columnas largas.
- Excel escapa textos que comienzan con `=`, `+`, `-` o `@` para evitar
  fórmulas inyectadas.
- No se exportan tokens, credenciales ni sesiones. El límite de 5000 se aplica
  antes de crear el archivo y no hay truncamiento silencioso.

## 5. Seguridad y limitaciones

- Cada endpoint Reports usa `requireAdmin`, valida token con `auth.getUser()` y
  comprueba perfil activo con rol `ADMIN`.
- Cada RPC es `SECURITY DEFINER`, fija `search_path`, verifica ADMIN y solo
  concede ejecución a `authenticated` además de los permisos internos del
  entorno Supabase.
- El dashboard no consulta todos los tickets en el navegador: recibe
  agregados calculados en PostgreSQL.
- El historial permite atribuir resoluciones/cancelaciones cuando existe el
  evento y su actor. Los registros sin actor se conservan, pero no se inventa
  una persona.
- Resoluciones, Cancelaciones y Primera atención continúan pendientes como
  pestañas de Reportes; sus consultas no deben presentarse como implementadas.
- No se afirma SLA, productividad, ahorro, satisfacción ni gratuidad.
- No existe congelación de datos: un corte se conserva como parámetro del
  resultado, pero una exportación posterior consulta el estado que exista en
  ese momento.

## 6. Evidencias y pruebas pendientes

| Funcionalidad | Evidencia capturada | Qué demuestra | Pendiente/limitación |
| --- | --- | --- | --- |
| Inicio ADMIN | RPC local y controles de Recovery; KPIs históricos registrados | Fórmulas y estructura del agregado | Sesión cloud y revisión visual en navegador |
| Incidencias | JSON, paginación, filtros y exportaciones locales | Total, columnas y autorización ADMIN | Revisión visual final de Excel/PDF |
| Vigentes | JSON, paginación, prioridades y exportaciones locales | Corte, total y orden | Revisión visual final de Excel/PDF |
| PDF/Excel | HTTP 200, firmas y tamaños en pruebas anteriores | Archivos generados | Abrir manualmente todas las páginas y hojas |
| Remote RPC | Inspección read-only de `obtener_inicio_admin(date,date)` | Función, firma, `SECURITY DEFINER`, ADMIN y America/Lima | El remoto no tiene historial de migraciones registrado |
| Recovery | Conteos, FK, secuencias, funciones, triggers y RLS | Restauración aislada del negocio | No recupera automáticamente Auth, contraseñas, sesiones ni Storage |
| CI | Workflow definido para PR y `main` | Check/build/imágenes en GitHub | Ejecución visible de GitHub pendiente si no está publicada |
| Terraform | Importación y plan sin cambios | Configuración importada sin crear proyectos | Estado remoto protegido pendiente |

Los valores históricos `15`, `6`, `63.44` y `0.12` corresponden a pruebas de
una versión anterior del dashboard y no se presentan como evidencia del
resumen mensual actual.
