# design.md — Diseño del sistema de incidencias

## Dirección visual

Producto interno de soporte TI para SACOS PISCO S.A.C. Interfaz profesional, formal, sobria y rápida de entender. Idioma español. La marca proporcionada dice «GRUPO sapisco» y combina naranja y gris; conservar el logo original y usar «SACOS PISCO · Soporte TI» en el producto. No redibujar el logo ni inventar una nueva identidad.

Estética: superficies neutras, bordes discretos, tipografía limpia, jerarquía clara y naranja como acento. Evitar degradados intensos, fondos decorativos, glassmorphism, emojis, tarjetas excesivas y animaciones continuas. Priorizar la lectura de tickets y sus acciones.

## Logo

Ubicación propuesta: `apps/web/public/brand/logo.png`. Mantener proporción y transparencia originales; `object-fit: contain`; nunca estirar, recolorear o aplicar filtros que cambien la marca. El archivo recibido tiene margen interno amplio: comprobar su área visible antes de definir tamaños. Si necesita recorte, conservar el original y producir una copia derivada solo para eliminar espacio vacío.
En superficies donde el gris no sea legible, usar un contenedor claro discreto, tanto en claro como en oscuro. Alt «Grupo Sapisco»; si hay texto equivalente adyacente, usar alt vacío para evitar repetición. Encabezado de login: ancho visible 180–220 px; sidebar: 140–160 px como objetivo, ajustado al margen interno.

## Tokens de color

Colores propuestos inspirados en el logo; no son valores corporativos oficiales. Implementar como variables CSS semánticas y conectarlas con Tailwind. Verificar contraste de las combinaciones reales; no asumir que todos los cruces cumplen WCAG.

| Token         | Claro   | Oscuro  |
| ------------- | ------- | ------- |
| background    | #F8FAFC | #0F172A |
| surface       | #FFFFFF | #172033 |
| surface-muted | #F1F5F9 | #1E293B |
| text          | #0F172A | #F8FAFC |
| text-muted    | #475569 | #CBD5E1 |
| border        | #CBD5E1 | #475569 |
| primary       | #C2410C | #FB923C |
| primary-hover | #9A3412 | #FDBA74 |
| on-primary    | #FFFFFF | #0F172A |
| focus         | #9A3412 | #FDBA74 |

El naranja del logo se reserva para identidad; las acciones usan el token primary para favorecer legibilidad. Tokens de error, éxito, advertencia e información se definen con texto/fondo específicos para cada tema. Un estado siempre incluye texto; no depender únicamente de color.

Tema: claro, oscuro y sistema. Por defecto seguir el sistema; persistir la elección explícita en localStorage. Aplicar tema antes del primer pintado de forma compatible con CSP para evitar destellos. Configurar `color-scheme`. El selector debe ser accesible y mostrar la opción actual. Verificar componentes, menús, gráficos y formularios en ambos temas.

## Tipografía, espacio y forma

- Fuente: Inter si está disponible localmente; fallback system-ui, sans-serif. No depender de una descarga externa para mostrar contenido.
- Texto base 16 px; texto secundario 14 px; títulos de página 24–30 px; encabezados de sección 18–20 px. Evitar texto operativo menor de 12 px.
- Interlineado 1.5 en cuerpo. Títulos con peso 600–700. Usar tabular-nums para métricas y códigos.
- Espaciado basado en 4 px: 4, 8, 12, 16, 24, 32 y 48. Padding de página 16 px móvil, 24 px tablet y 32 px escritorio.
- Radios: 8 px controles, 12 px paneles, píldora para badges. Sombras suaves en menús y diálogos; paneles principalmente con borde.
- Iconos Lucide de una sola familia, 18–20 px habituales. Los iconos decorativos se ocultan a tecnologías de asistencia.

## Layout y responsive

Desktop desde 1024 px: sidebar 240 px, encabezado 64 px y contenido fluido con máximo aproximado de 1440 px. Sidebar contiene logo, navegación y usuario. Encabezado contiene título contextual, selector de tema y acciones pertinentes.
Tablet 768–1023 px: navegación en drawer cuando no haya espacio. Móvil menor de 768 px: una columna, encabezado compacto, navegación con botón y drawer; acciones apiladas cuando sea necesario. Sin scroll horizontal de página a 320 px.
Drawer móvil: cerrar con Escape, foco contenido mientras esté abierto y retorno al botón al cerrar. No depender de hover.
Listados: tabla en escritorio; en móvil tarjetas compactas con código, título, estado, prioridad y responsable. Si una tabla necesita scroll horizontal, limitarlo a su contenedor y ofrecer un nombre accesible. Filtros se reordenan sin perder sus valores.
Comprobar 320, 375, 768, 1024 y 1440 px, además de zoom 200 %. Usar contenido largo y nombres extensos en las comprobaciones.

## Pantallas iniciales

1. Login: logo, título «Acceso al sistema», campos etiquetados, mostrar/ocultar contraseña, botón «Ingresar» y errores claros. Sin registro público.
2. Inicio: cuatro métricas relevantes al rol, resumen de pendientes y acceso a tickets. Evitar gráficos decorativos.
3. Mis tickets: búsqueda, filtros, lista y botón «Nuevo ticket».
4. Nuevo ticket: título, categoría, prioridad y descripción; área inferida del perfil; ayuda breve y acciones «Registrar ticket»/«Cancelar».
5. Detalle: código y título, badges, datos del solicitante y técnico, descripción, acciones permitidas e historial cronológico. Resolución y cancelación visibles cuando existan.
6. Bandeja de soporte: sin asignar y asignados; acción «Tomar ticket» con feedback y conflicto claro si otro técnico lo tomó.
7. Reportes: filtros, métricas con unidades y cantidad de casos, desglose por categoría/prioridad y equivalente textual/tabular de gráficos.
8. Administración: usuarios y catálogos sencillos; activación/desactivación y cambios de rol protegidos.

Visibilidad por rol en navegación y acciones. El servidor siempre verifica permisos aunque la UI oculte botones.

## Componentes reutilizables

| Grupo    | Componentes previstos                                                                                                         |
| -------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Layout   | AppShell, Sidebar, Header, MobileNavigation, PageHeading                                                                      |
| UI       | Button, IconButton, Input, Textarea, Select, FormField, Badge, Alert, EmptyState, Skeleton, Dialog, Pagination, ThemeSelector |
| Tickets  | TicketForm, TicketTable, TicketCard, TicketFilters, TicketStatusBadge, TicketPriorityBadge, TicketActions, TicketHistory      |
| Reportes | MetricCard, ReportFilters, CategorySummary                                                                                    |

Crear un componente cuando tenga una responsabilidad clara o reutilización real. Mantener la lógica de negocio fuera de UI genérica. Componentes Astro por defecto; React para estados interactivos complejos. Preferir controles HTML nativos y patrones accesibles comprobados antes de implementar widgets personalizados.

Button: variantes primary/secondary/ghost/danger y estados loading/disabled. Input: ayuda, error y etiqueta asociados. Dialog: nombre accesible, gestión de foco y cierre con Escape. Pagination: página actual y botones con nombres claros. Badges especializados contienen etiquetas de dominio; Badge genérico solo apariencia.

## Estados y comportamiento

- Carga: skeleton para paneles/listas; botones con progreso textual, impedir doble envío sin perder valores.
- Vacío: explicar qué falta y ofrecer una acción cuando sea pertinente.
- Error: mensaje en español y reintento cuando tenga sentido; no mostrar stack traces.
- Éxito: feedback breve mediante status accesible, sin modal para cada operación.
- Confirmar cancelaciones, cambios de rol y acciones difíciles de revertir con contexto específico.
- Búsqueda/filtros preservados al volver del detalle. Formularios conservan datos ante fallos recuperables.
- Fecha visible en formato peruano y zona America/Lima. Evitar métricas ambiguas como «Tiempo: 5».

Estados visuales: abierto/información; en progreso/advertencia; resuelto/éxito; cerrado/neutro; cancelado/error. Incluir nombre escrito. Prioridad alta distinguible del estado cancelado por etiqueta e icono.

## Accesibilidad objetivo: WCAG 2.2 AA

- HTML semántico, landmarks, un h1 por página y títulos jerárquicos. Enlace «Saltar al contenido».
- Contraste mínimo 4.5:1 para texto normal y 3:1 para texto grande y elementos de interfaz necesarios.
- Todo operable con teclado, foco visible de 2–3 px y nunca oculto por encabezados o overlays. Orden de foco natural.
- Objetivo práctico de controles táctiles: 44 × 44 px; cumplir mínimo AA y separación cuando haya controles compactos.
- Labels persistentes; no usar placeholder como etiqueta. Marcar errores con aria-invalid y asociarlos mediante aria-describedby; enfocar resumen de errores cuando corresponda.
- Feedback con aria-live apropiado; icon buttons con nombre accesible. No añadir ARIA redundante o incorrecto.
- Respetar prefers-reduced-motion. Transiciones cortas 120–180 ms, sin animación necesaria para comprender acciones.
- Revisar con teclado y herramienta automatizada; ninguna herramienta por sí sola acredita conformidad completa.

## Criterios para considerar terminada una pantalla

Funciona en claro/oscuro y móvil/escritorio; tiene estados de carga/vacío/error; se usa con teclado; contenido realista no desborda; permisos y errores concuerdan con el backend; reutiliza tokens y componentes; no expone detalles técnicos innecesarios. Revisar visualmente y corregir antes de avanzar.

## Primera implementación visual

Crear solo tokens, tema, logo, layout base y una página de ejemplo con encabezado, formulario y lista ficticia claramente identificada. Validar el lenguaje visual antes de replicarlo a todo el sistema. Los datos ficticios no deben mezclarse silenciosamente con los del entorno conectado.

## Decisiones visuales finales de la etapa inicial

- Tailwind CSS es la capa principal para layout, espaciado, tipografía,
  controles, tablas, responsive y estados visuales. Las vistas no crean CSS
  por página ni clases semánticas duplicadas para componentes.
- `src/styles/global.css` conserva exclusivamente los tokens semánticos
  claro/oscuro, `color-scheme`, reset tipográfico, foco global y
  `prefers-reduced-motion`; esos tokens se exponen a Tailwind mediante
  `@theme inline`.
- La navegación usa una sidebar sobria de 240 px en escritorio, con logo,
  identidad del usuario y únicamente rutas existentes. En móvil se convierte
  en un bloque vertical accesible, sin depender de hover.
- El contenido usa superficies puntuales con sombra muy suave o fondo
  diferenciado; se evita envolver cada elemento en una tarjeta. Las tablas
  mantienen una superficie continua y en móvil pasan a filas compactas.
- El naranja se reserva para acciones primarias, enlaces activos y foco; los
  estados de ticket usan etiquetas con texto y contraste por tema.
- Formularios usan controles de 44 px como objetivo, labels persistentes,
  errores asociados y acciones agrupadas. Login y dashboard comparten los
  mismos tokens, radios y ritmo de espaciado.
