# Guía rápida para editar el diseño

| Qué quiero modificar | Archivo exacto | Qué propiedad o sección editar |
| --- | --- | --- |
| Menú, rutas, etiquetas, iconos y visibilidad por rol | `src/lib/config/navigation.ts` | `navigationItems`, `roles`, `href`, `icon` y `visibleNavigation` |
| Marca, logo, nombre y texto del pie | `src/lib/config/brand.ts` | `brand.company`, `brand.product`, `brand.logoSrc`, `brand.logoAlt` y `brand.footer` |
| Barra superior y cuenta | `src/components/layout/TopBar.astro` | Estructura de utilidades, `Mi cuenta`, tema y cierre de sesión |
| Logo, navegación horizontal y Crear ticket | `src/components/layout/AppHeader.astro` | Layout del encabezado y acción principal |
| Menú de escritorio y móvil | `src/components/layout/AppNavigation.astro` | Renderizado compartido y clases responsive |
| Pie de página | `src/components/layout/AppFooter.astro` | Estructura; el texto de marca se edita en `brand.ts` |
| Estructura general | `src/components/layout/AppShell.astro` | Orden de `TopBar`, `AppHeader`, contenido y `AppFooter` |
| Título, descripción y acciones de página | `src/components/ui/PageHeader.astro` | Props `title`, `description` y slot `actions` |
| Indicadores reales | `src/components/ui/StatCard.astro` | Presentación; los valores se pasan por props desde la página |
| Paneles de secciones | `src/components/ui/SectionPanel.astro` | Borde, radio, encabezado y slot de contenido |
| Estructura compartida de tablas | `src/components/ui/TableFrame.astro` | Contenedor, título, toolbar, total y slots de tabla/paginación |
| Paginación de tablas | `src/components/ui/TablePagination.astro` | `page`, `total`, `pageSize`, `href` y `query`; no añadir controles nuevos |
| Colores, tipografía, radios y tokens | `src/styles/global.css` | `@theme inline`, variables `:root` y tema oscuro |
| Estilos de todas las tablas | `src/styles/global.css` | Clases `table-frame`, `table-toolbar`, `table-scroll`, `data-table`, `table-pagination` y `table-page-button` |
| Contenido de Inicio por rol | `src/pages/dashboard.astro` | Consultas existentes y composición de `PageHeader`, `StatCard` y `SectionPanel` |
| Tablas de Inicio por rol | `src/pages/dashboard.astro` | Clases `data-table` y `table-scroll`; conservar listas recientes y estados vacíos |
| Datos de Mi perfil | `src/pages/dashboard/perfil.astro` | Presentación; la autenticación y los datos vienen de `getAppAuthContext` |
| Tabla de Mis tickets | `src/pages/dashboard/tickets/index.astro` | Columnas existentes y `TablePagination` con `page`, `total` y `pageSize` |
| Tabla de Soporte | `src/pages/dashboard/soporte/index.astro` | Pestaña `tab`, acción «Tomar ticket» y `TablePagination` |
| Tabla administrativa | `src/pages/dashboard/admin/tickets/index.astro` | Consulta autorizada y `TablePagination` |
| Desgloses de Reportes | `src/pages/dashboard/reportes.astro` | Filas existentes dentro de `TableFrame`; conservar filtros y métricas |

No se deben añadir permisos, rutas, métricas ni consultas desde estos archivos
visuales. La autorización continúa en el servidor y los valores de indicadores
deben proceder de agregados autorizados, no del tamaño de una página.
