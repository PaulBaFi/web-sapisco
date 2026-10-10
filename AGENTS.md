# AGENTS.md — Sistema de incidencias SACOS PISCO

## Propósito y forma de trabajo

Construir desde cero un prototipo académico de soporte TI para SACOS PISCO S.A.C. El usuario conoce desarrollo web, pero está aprendiendo Docker. Responder en español, explicar los comandos y trabajar por etapas pequeñas verificables.

Leer este archivo y `design.md` antes de modificar código. Aplicar estas reglas a todo el repositorio. Las instrucciones explícitas del usuario prevalecen. No generar todo el sistema en una sola tarea ni agregar módulos sin necesidad. Revisar el estado actual antes de implementar. Resolver decisiones rutinarias y solicitar aclaración únicamente si falta información imprescindible.

Después de cada tarea: describir qué cambió, cómo probarlo, resultado de las comprobaciones y siguiente paso. No afirmar que algo funciona sin haberlo comprobado. Si no se puede ejecutar una comprobación, indicarlo. No crear commits ni publicar cambios salvo instrucción del usuario; el despliegue se habilita cuando se solicite esa etapa.

## Stack y arquitectura objetivo

- Astro + TypeScript estricto + Tailwind CSS. React únicamente para interacciones que lo justifiquen.
- Supabase Auth, PostgreSQL y Storage. Zod para validación compartida.
- Node.js + TypeScript para dos APIs pequeñas: tickets y reportes. Elegir un único framework HTTP sencillo al iniciar los servicios y documentarlo.
- Dockerfiles para las APIs; Docker Compose para coordinarlas localmente. Astro puede ejecutarse inicialmente fuera de Docker.
- Vercel para Astro y APIs; comprobar mediante una prueba mínima el soporte, configuración y costos de despliegue de contenedores antes de consolidar esta decisión. Consultar documentación oficial vigente.
- GitHub para control de versiones y CI; Terraform para recursos de Vercel; migraciones SQL para el esquema de Supabase.
- Fijar versiones compatibles al preparar el proyecto y conservar el lockfile. Usar npm como gestor inicial. No instalar dependencias redundantes.

Separar realmente las APIs y sus responsabilidades. Supabase es un servicio administrado; no presentar carpetas o componentes UI como microservicios. Base compartida aceptable para este prototipo: tickets escribe el dominio de incidencias y reportes tiene acceso de lectura limitado. Documentar esta simplificación. Compose coordina el laboratorio local; no reemplaza una demostración de despliegue cloud.

## Estructura objetivo (crear gradualmente)

Durante la prueba inicial, Astro permanece provisionalmente en la raíz del
repositorio (`src/`, `public/` y su configuración). La migración posterior a
`apps/web/` se hará en una etapa separada, sin moverlo en esta prueba.

```text
AGENTS.md
design.md
apps/web/
  public/brand/logo.png
  src/components/ui/
  src/components/layout/
  src/components/tickets/
  src/components/reports/
  src/layouts/
  src/pages/
  src/lib/
  src/styles/
services/tickets/src/
services/reports/src/
packages/shared/src/
supabase/migrations/
supabase/seed.sql
infra/terraform/
docs/
compose.yaml
```

Mantener nombres consistentes. Componentes PascalCase; páginas y rutas según convenciones de Astro. No crear carpetas vacías para simular avance. Las implementaciones SSR de Astro deben usar el adaptador del destino; no asumir que un mismo build sirve para Node y Vercel sin configuración.

## Alcance y reglas de negocio de la primera versión

Roles: SOLICITANTE, TECNICO y ADMIN. Cada usuario pertenece a un área. Todos pueden registrar tickets propios; el administrador no registra en nombre de otro.

1. Ticket: código único generado en servidor, título (5–120 caracteres), descripción (10–3000), categoría, prioridad y área obtenida del perfil. Prioridades: baja, media y alta. Catálogos iniciales: PC/Laptop, Impresora, Conectividad, Sistemas y Otros.
2. Estados: ABIERTO, EN_PROGRESO, RESUELTO, CERRADO y CANCELADO. Los nuevos tickets quedan abiertos y sin técnico.
3. El solicitante consulta sus tickets. Los técnicos consultan pendientes sin asignar y sus asignados. El administrador consulta todos y gestiona usuarios, catálogos y asignaciones.
4. Un técnico puede tomar un ticket abierto sin asignar. La toma debe ser atómica en base de datos: dos solicitudes simultáneas no pueden adjudicar el mismo ticket. No usar retrasos de interfaz para prevenir esa condición.
5. El administrador puede asignar o reasignar tickets abiertos o en progreso. Hay como máximo un técnico activo por ticket. La primera asignación cambia a EN_PROGRESO y registra el primer instante de atención.
6. Solo el técnico asignado o el administrador puede resolver un ticket en progreso. La resolución escrita es obligatoria (10–3000 caracteres). Registrar fecha de resolución.
7. El solicitante confirma RESUELTO → CERRADO o solicita corrección RESUELTO → EN_PROGRESO con motivo; al reabrir, invalidar la resolución vigente para los indicadores. Conservar el historial. Un ticket cerrado no se modifica.
8. El solicitante puede cancelar su ticket únicamente si está abierto y sin asignar. El administrador puede cancelar uno abierto o en progreso. Motivo obligatorio. Cancelado es terminal.
9. Registrar cambios de estado, prioridad y técnico con actor y fecha en el servidor. Usuarios normales no pueden alterar o borrar el historial.
10. No permitir borrar tickets desde la interfaz. Desactivar usuarios sin eliminar su historial. Solo el administrador asigna roles; registro público deshabilitado en la primera versión.

Alcance inicial: login por correo/contraseña, cierre de sesión, usuarios de prueba, panel por rol, tickets, historial y reportes. Segunda fase: adjuntos privados y comentarios. Posponer chat Realtime, canal público, Google OAuth, calificaciones, notificaciones externas y SLA contractual.

## Modelo de datos mínimo

roles, areas, usuarios (id asociado a auth.users, nombre, área, rol, activo), categorias, tickets e historial_ticket. Prioridad y estado pueden ser campos con restricciones CHECK para simplificar. Tickets incluye solicitante, técnico opcional, fechas de creación/primera atención/resolución/cierre, resolución y motivo de cancelación. Usar UUID, claves foráneas, índices relevantes y timestamps UTC. Mostrar fechas en America/Lima.

Toda modificación de esquema debe tener migración SQL. Datos de prueba ficticios en seed; nunca incluir contraseñas o registros reales. Una migración no copia cuentas Auth ni archivos Storage automáticamente. Documentar creación de usuarios de prueba de forma separada.

## Seguridad obligatoria desde el inicio

- Validar entradas en el servidor; la validación del cliente es complementaria.
- Verificar sesión, usuario activo, rol y propiedad del recurso en cada endpoint. No confiar en rol, solicitante o área enviados por el navegador.
- RLS en tablas expuestas y políticas verificadas por rol. Mantener tokens por usuario cuando sea posible; una clave administrativa omite RLS y exige controles explícitos en servidor.
- Nunca exponer service*role, claves secretas, tokens de Vercel o Terraform al cliente. No usar variables PUBLIC* para secretos. La clave pública de Supabase requiere RLS; no es una clave administrativa.
- No guardar `.env`, estados Terraform con secretos ni credenciales en Git. Entregar `.env.example` con valores ficticios y separar entornos.
- Sesiones mediante el flujo SSR oficialmente recomendado; cookies seguras y protección de operaciones contra solicitudes de origen no autorizado. Usar CORS limitado cuando haya APIs en otro dominio.
- Mensajes de error seguros; logs sin contraseñas, tokens o datos personales innecesarios.
- Adjuntos posteriores: bucket privado, permisos por ticket, límites de tamaño/tipo y enlaces temporales.

## Reportes y criterios de aceptación

Indicadores iniciales: tickets activos (abierto/en progreso), resueltos pendientes de confirmación, cerrados, cancelados y distribución por categoría/prioridad. Filtros por fecha de creación y área, autorizados según rol.
Tiempo de primera atención = primera asignación - creación. Tiempo de resolución = resolución vigente - creación. Excluir registros sin las fechas requeridas; mostrar el número de casos usados y la unidad. No llamar SLA a un promedio sin metas de servicio definidas. Comparar indicadores con una muestra calculada manualmente.

## Calidad y comprobaciones

Funciones cortas, tipos explícitos de dominio, consultas fuera de componentes visuales y errores controlados. Evitar `any`, duplicaciones y capas innecesarias. Compartir contratos de API sin acoplar las bases internas de ambos servicios.

Crear scripts reales antes de citarlos: `dev`, `build`, `check` y pruebas cuando corresponda. No presentar `check` como un linter independiente. Para UI reversible, comprobar visualmente sin tests que reproduzcan el código. Para permisos, transiciones y toma concurrente, implementar pruebas significativas. Verificar tema claro/oscuro, teclado, móvil y estados vacío/carga/error.

## Infraestructura y evidencias académicas

Docker: explicar imagen/contenedor/puerto/volumen, añadir healthchecks y no incluir secretos en imágenes. Usar contenedores sin privilegios cuando sea viable. No guardar datos persistentes en el filesystem de funciones cloud.
CI: instalación reproducible, tipos, build, pruebas críticas y construcción de imagen. CD: despliegue del entorno solicitado tras comprobaciones. Terraform debe administrar recursos reales verificables; Compose y CI no sustituyen IaC cloud. Proteger el estado y revisar `plan` antes de aplicar.
Documentar comparación de proveedores, arquitectura, prueba de contenedores cloud, permisos, monitoreo, límites/costos y respaldo/restauración. Distinguir lo implementado de lo propuesto; no afirmar certificación ISO ni disponibilidad garantizada por planes gratuitos.

## Orden de ejecución

1. Preparación: comprobar herramientas, configurar repositorio/base Astro y explicar comandos.
2. Prueba mínima: página Astro + API de salud en Docker + despliegue de prueba solicitado.
3. Migraciones, usuarios de prueba y seguridad Supabase.
4. Autenticación y layout conforme a design.md.
5. Flujo completo de tickets e historial.
6. Reportes.
7. Automatización, Terraform y documentación.
8. Adjuntos/comentarios si queda tiempo.

No implementar etapas posteriores por anticipado. Cada etapa debe terminar con un resultado reproducible.
