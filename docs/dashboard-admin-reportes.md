# Dashboard gerencial de ADMIN

## Inicio ADMIN actual

Inicio usa `GET /reports/admin-home` y calcula automáticamente el mes
calendario actual en `America/Lima`, sin filtros de usuario:

- **Creados:** `created_at` dentro del mes.
- **Resueltos:** última resolución registrada por ticket dentro del mes.
- **Cancelados:** último evento de cancelación dentro del mes.
- **Vigentes:** tickets actualmente `ABIERTO` o `EN_PROGRESO`, sin importar su
  mes de creación; se muestran como «Al momento».
- **Primera atención:** promedio de `fecha_primera_atencion - created_at` cuando
  la primera atención ocurre en el mes, con cantidad de casos válidos.

Incluye top 5 de responsables de resolución desde historial, dona de estado
actual de tickets creados en el mes y evolución diaria de creados/resueltos.
Las reaperturas no duplican una resolución: se usa la última resolución del
ticket en el periodo. Fechas faltantes no se convierten en cero y los títulos
que parezcan pruebas no se excluyen porque no existe una marca fiable.

## Reportes implementados

Actualmente están implementados **Incidencias** y **Vigentes**. Resoluciones,
Cancelaciones y Primera atención permanecen pendientes y no deben presentarse
como disponibles.

**Incidencias** requiere fechas de creación, permite filtros opcionales,
pagina a 10 filas y exporta todas las filas autorizadas hasta 5000. **Vigentes**
usa fecha de corte de servidor, filtra el estado actual y conserva el corte en
la tabla y exportaciones; ordena por prioridad, antigüedad e ID.

## Fuentes y fórmulas

El dashboard usa el endpoint `GET /reports/admin-dashboard`, protegido por el
mismo middleware que exige sesión, usuario activo y rol `ADMIN`. El agregado se
calcula en PostgreSQL mediante `public.obtener_dashboard_admin`; no descarga la
base ni cuenta elementos de una página.

La página completa de Reportes usa `obtener_reporte_admin_detalle` para unificar
filtros, KPIs, gráficos y detalle. Sus exportaciones pasan por la ruta SSR
`/dashboard/reportes/export`, que conserva el token en el servidor y expone
solo los archivos resultantes.

La interfaz actual presenta las pestañas **Incidencias** y **Vigentes**. Cada
una conserva sus filtros pertinentes, muestra una vista previa de 10 filas y
exige generar el resultado antes de exportar. Resoluciones, Cancelaciones y
Primera atención permanecen pendientes y no deben presentarse como disponibles.

| Indicador | Fórmula y fecha | Filtro |
| --- | --- | --- |
| Pendientes actuales | `estado IN ('ABIERTO','EN_PROGRESO')` | Fotografía actual; aplica área, no periodo |
| Sin asignar | Pendientes actuales con `tecnico_id IS NULL` | Fotografía actual; aplica área, no periodo |
| Antigüedad máxima | `now() - min(created_at)` entre pendientes actuales | Fotografía actual; America/Lima para presentación |
| Primera atención | `fecha_primera_atencion - created_at` cuando ambas existen y el resultado no es negativo | Tickets creados en el periodo y área seleccionados |
| Resolución | `fecha_resolucion - created_at` cuando el estado actual es RESUELTO/CERRADO y las fechas son válidas | Tickets creados en el periodo y área seleccionados |
| Creados por semana | Agrupa `created_at` convertido a America/Lima | Actividad del periodo y área |
| Resueltos por semana | Agrupa `fecha_resolucion` vigente convertido a America/Lima | Actividad del periodo y área; excluye cancelados |
| Por área/categoría | Conteo de tickets por `area_id`/`categoria_id` | Tickets creados en el periodo y área |
| Carga por técnico | Pendientes actuales agrupados por `tecnico_id`, con `Sin asignar` | Fotografía actual; aplica área |

Los promedios muestran minutos y cantidad de casos. Si no hay casos con fechas
válidas, se muestra «Sin casos», no cero. La resolución anterior no se suma al
reabrir: `reabrir_ticket_controlado` limpia `resolucion` y
`fecha_resolucion`, por lo que el cálculo representa la resolución vigente.
Una nueva resolución posterior a la reapertura se contabiliza cuando vuelve a
estar vigente.

## Filtros y tabla de atención

`desde` y `hasta` son fechas inclusivas interpretadas como límites de día en
`America/Lima`; el periodo afecta actividad, promedios y distribuciones, pero
no oculta los pendientes actuales. `area_id` se aplica a ambos grupos.

La tabla «Tickets que requieren atención» usa solo pendientes actuales y ordena
por prioridad (`alta`, `media`, `baja`), ausencia de asignación y antigüedad
ascendente (`created_at`). Muestra hasta 25 casos para mantener la respuesta
acotada; el KPI y los agregados no tienen ese límite.

No existe una marca de origen que identifique tickets de pruebas técnicas. Los
títulos no se filtran por texto ni se excluyen: cualquier revisión de esos
registros debe usar una señal de datos fiable futura, no coincidencias
arbitrarias.

## Presentación y limitaciones

Los gráficos principales se renderizan con `src/components/reports/AdminDashboardCharts.tsx`
usando Recharts, hidratado únicamente en el dashboard ADMIN. Incluyen ejes,
leyendas, tooltips, unidades y una lista textual equivalente para accesibilidad.
Las áreas,
categorías y técnicos se calculan con los datos disponibles; no se presentan
porcentajes, SLA, productividad, tendencias ni ahorros.

La primera atención se basa en `fecha_primera_atencion`, que solo se registra
al tomar/asignar un ticket. La resolución se basa en `fecha_resolucion`; no se
usa `updated_at` como sustituto. Los tickets antiguos sin esas fechas quedan
fuera del promedio y su cantidad se refleja en `cases`.

## Verificación

La validación debe contrastar el RPC con consultas de control locales:

```sql
select count(*) from public.tickets where estado in ('ABIERTO', 'EN_PROGRESO');
select count(*) from public.tickets where estado in ('ABIERTO', 'EN_PROGRESO') and tecnico_id is null;
select avg(extract(epoch from (fecha_primera_atencion - created_at)) / 60)
from public.tickets
where fecha_primera_atencion is not null and fecha_primera_atencion >= created_at;
select avg(extract(epoch from (fecha_resolucion - created_at)) / 60)
from public.tickets
where estado in ('RESUELTO', 'CERRADO')
  and fecha_resolucion is not null and fecha_resolucion >= created_at;
```

La comprobación de entorno real requiere aplicar la migración y ejecutar el
endpoint con una sesión ADMIN; no se usan credenciales de producción en las
pruebas locales.

### Verificación local ejecutada

Se aplicó `20261015000100_admin_dashboard.sql` únicamente en
`supabase-recovery` (`127.0.0.1:55422`) y se ejecutó el RPC dentro de una
transacción revertida, simulando los claims de un ADMIN local. El RPC devolvió:

- pendientes: **15**;
- sin asignar: **6**;
- primera atención: **63.44 minutos**, **14 casos**;
- resolución vigente: **0.12 minutos**, **3 casos**.

Las consultas de control devolvieron respectivamente **15**, **6**, **14** y
**3** para esos mismos conteos. No se ejecutó contra producción y la
transacción de control terminó con `ROLLBACK`.

## Exportaciones

- Excel genera las hojas `Resumen` y `Detalle`, con encabezados filtrables,
  fechas/números como tipos de Excel y todos los registros autorizados hasta
  un límite explícito de 5000.
- Las columnas de `Detalle` varían según el reporte seleccionado; la vista
  previa y el XLSX comparten el mismo conjunto completo autorizado.
- PDF genera resumen ejecutivo, indicadores, barras resumidas y una tabla
  compacta de detalle. El XLSX es la exportación completa; el PDF limita la
  tabla visible para mantener la legibilidad y lo comunica en el documento.
- Textos que comienzan con `=`, `+`, `-` o `@` se escapan antes de entrar a
  celdas para evitar fórmulas inyectadas.
- Validación local: JSON `200` con 26 detalles, XLSX `200` de 9389 bytes con
  firma ZIP `PK`, y PDF `200` de 3122 bytes con firma `%PDF`.
- `exceljs` queda protegido con un override de `uuid@11.1.1`; la auditoría del
  servicio reports terminó sin vulnerabilidades.
