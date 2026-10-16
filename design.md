# SAPISCO — Especificación de diseño

## 1. Dirección visual y alcance

La referencia principal es la captura de GRUPO SAPISCO: barra superior negra, encabezado blanco con logo y navegación horizontal, botón naranja «Crear ticket», fondo gris claro y pie discreto. Esta dirección reemplaza las reglas anteriores inspiradas en Postman y cualquier instrucción que exija sidebar en escritorio.

El cambio debe ser estructural: eliminar el sidebar y su espacio reservado, reorganizar la navegación en el encabezado y ampliar el contenido. Cambiar únicamente colores o radios no cumple el objetivo.

La captura define la envolvente visual. Su centro vacío con el nombre de la empresa NO sustituye el dashboard funcional ya implementado. Mantener Inicio, Mi perfil, datos reales, totales completos, acciones y permisos por rol.

## 2. Estructura general

Orden vertical: barra de utilidades → encabezado de navegación → contenido principal → pie de página.

- Aplicación con altura mínima de pantalla y layout flex vertical.
- Sin sidebar persistente, rail lateral ni márgenes reservados para ellos.
- Encabezados y pie de ancho completo; interior alineado al mismo contenedor que el contenido.
- Contenedor de ancho máximo 1280 px, centrado; padding lateral de 32 px en escritorio, 24 px en tablet y 16 px en móvil.
- Contenido principal flexible, con padding vertical de 28–32 px.
- Pie al final del documento o al fondo de la ventana cuando haya poco contenido; nunca superpuesto.
- No usar posicionamiento fijo o absoluto para centrar el contenido o situar el pie.

## 3. Barra superior negra

- Altura aproximada de 32 px en escritorio, fondo #202020 y texto #E5E7EB.
- Utilidades alineadas a la derecha dentro del contenedor.
- «Mi cuenta» con icono de usuario abre `/dashboard/perfil`. Es funcional y accesible mediante teclado.
- Conservar el control de tema existente y el cierre de sesión; pueden agruparse en un menú de cuenta accesible si ya existe un patrón apropiado.
- No añadir «Sistema» como enlace decorativo: incluirlo solo si hay un destino o acción existente que lo justifique.
- Los menús deben tener foco visible, estado expandido y cierre con Escape. No crear controles sin función.

## 4. Encabezado principal

- Fondo blanco en tema claro, altura mínima de 64 px y borde inferior fino #E2E4E7.
- Composición en una fila: logo a la izquierda, navegación al centro y acción principal a la derecha.
- Reutilizar el archivo de logo existente; ancho aproximado 140–160 px, altura máxima 40 px, proporción intacta y sin redibujarlo con texto.
- Logo enlazado al Inicio autenticado.
- Navegación horizontal con separación de 20–24 px, texto de 14 px y peso 500.
- Página activa: texto naranja oscuro y subrayado inferior de 2 px. Usar `aria-current="page"`.
- Hover discreto, sin convertir cada enlace en una tarjeta o botón grande.
- «Crear ticket»: icono Plus de 18 px, altura 40 px, padding horizontal 16 px y radio 8 px. Reutilizar la ruta y autorización actuales.
- La cabecera no debe ocultar contenido ni generar scroll horizontal en la página.

## 5. Navegación según módulos reales

Inspeccionar las rutas y condiciones actuales antes de construir el menú. Reutilizar sus nombres y destinos. No inventar rutas, módulos o permisos a partir de la captura.

- Inicio: visible para los roles autorizados actuales.
- Mis tickets: conservar acceso a solicitudes propias.
- Soporte: conservar solo para los roles que ya tienen acceso.
- Administración y Reportes: conservar las restricciones actuales.
- Mi perfil: accesible desde «Mi cuenta» para cada usuario autenticado.
- No añadir Chat IRL, Técnicos ni Control de usuarios por aparecer en la referencia si esos módulos no existen.
- Cuando Administración tenga varias páginas existentes, agruparlas en un desplegable accesible, sin crear páginas nuevas.
- Mantener contexto activo en rutas hijas, evitando marcar simultáneamente Inicio y otro módulo.

## 6. Paleta y tipografía

Estos valores son especificaciones de implementación inspiradas en la captura, no una extracción exacta de sus colores.

| Token                          | Claro   | Oscuro  |
| ------------------------------ | ------- | ------- |
| Fondo de aplicación            | #F1F2F3 | #151719 |
| Superficie principal           | #FFFFFF | #202326 |
| Superficie secundaria          | #F7F8F9 | #272B2F |
| Barra superior                 | #202020 | #101112 |
| Texto principal                | #252525 | #F3F4F6 |
| Texto secundario               | #626970 | #B4BBC3 |
| Bordes                         | #E2E4E7 | #383E44 |
| Naranja de marca               | #FF8500 | #FF981F |
| Acción sólida con texto blanco | #B84D00 | #B84D00 |
| Enlace/acento legible          | #A74400 | #FFAD5C |

- Usar naranja brillante en acentos y elementos decorativos. Para botones de texto pequeño blanco, usar el tono oscuro y comprobar contraste.
- Mantener colores semánticos de estado con texto e icono; no transmitir significado solo con color.
- Reutilizar la fuente sans-serif instalada o la pila del sistema; no descargar fuentes ni instalar dependencias.
- Texto base 14–16 px, interlineado 1.5; títulos de página 24–28 px y peso 600–700.
- Evitar mayúsculas en todos los textos. Mantener mayúsculas solo en marca y etiquetas breves cuando corresponda.

## 7. Contenido y superficies

- Cada página comienza con título y descripción breve; acciones alineadas a la derecha cuando haya espacio.
- Espaciado basado en múltiplos de 4 px; separación entre secciones de 24 px.
- Paneles blancos con borde de 1 px y radio de 8 px; sombra ausente o casi imperceptible.
- Evitar tarjetas anidadas, sombras grandes, gradientes y bloques decorativos que resten espacio a los datos.
- Tablas, formularios y listas mantienen controles, filtros, paginación y acciones existentes.
- No convertir todo el contenido en una gran tarjeta flotante con margen excesivo.
- Las tablas extensas pueden desplazarse horizontalmente dentro de su contenedor. La página completa no debe desbordarse.

### Sistema compartido de tablas

- Las tablas usan `src/components/ui/TableFrame.astro` para contenedor, título,
  barra de herramientas, total y slot de contenido.
- `src/components/ui/TablePagination.astro` centraliza el resumen «Mostrando
  … de …», botones Anterior/Siguiente, páginas numeradas, elipsis y
  `aria-current`.
- `src/styles/global.css` centraliza las clases `table-frame`, `table-toolbar`,
  `table-scroll`, `data-table`, `table-pagination` y `table-page-button`.
- Las tablas conservan columnas, filtros, acciones y datos actuales; no se
  añaden búsquedas u ordenación si la página no las tenía.

### Dashboard gerencial ADMIN

- Los gráficos del dashboard ADMIN se presentan en
  `src/components/reports/AdminDashboardCharts.tsx` con Recharts; solo este
  dashboard hidrata componentes React.
- La fuente de datos sigue siendo el agregado autorizado de
  `getAdminDashboard`; no se pasan tokens al cliente.
- Los gráficos deben mantener leyendas, tooltips, unidades y una alternativa
  textual accesible. Los dashboards TECNICO y SOLICITANTE no se alteran.

## 8. Inicio funcional según rol

Conservar la implementación actual y adaptar únicamente su presentación. No mostrar una pantalla vacía con «GRUPO SAPISCO» en el centro.

### ADMIN

- Resumen real obtenido del servicio de reportes existente.
- Indicadores disponibles en una franja compacta: hasta cuatro columnas en escritorio, dos en tablet y una en móvil.
- Tickets recientes en una sección amplia con enlace al listado autorizado.
- Mostrar unidades y contexto de las métricas existentes. No inventar SLA, tendencias, porcentajes ni gráficos sin datos.

### TECNICO

- Totales completos de pendientes sin asignar y tickets asignados al usuario actual.
- Listas recientes en dos columnas cuando haya espacio; apiladas en móvil.
- Acceso a la bandeja de soporte y al detalle de cada ticket según las reglas existentes.

### SOLICITANTE

- Total autorizado de sus propios tickets y lista reciente.
- Acceso a crear ticket y a sus solicitudes.
- Conservar cualquier desglose ya implementado; no simular indicadores adicionales.

### Exactitud

- Mantener `data.total` o el agregado completo autorizado; nunca sustituirlo por `items.length` de una página.
- No descargar todos los tickets para construir indicadores.
- No cambiar consultas, API, SQL o permisos como parte del rediseño.
- Conservar estados de error y vacío. Añadir carga solo en vistas que realmente carguen de forma asíncrona.

## 9. Mi perfil

- Conservar `/dashboard/perfil`, su protección y los datos reales desde Auth y el perfil existente.
- Mostrar nombre, correo, rol, área y estado con etiquetas claras.
- Vista de consulta: sin formularios de edición ni botones sin operación.
- Contenedor de lectura de aproximadamente 800 px, alineado al inicio del contenido.
- Datos en dos columnas en escritorio y una en móvil; permitir ajuste de correos largos.
- «Mi cuenta» debe abrir esta vista desde todas las páginas del shell.

## 10. Responsive

- Desde 1100 px: navegación horizontal completa si cabe.
- Por debajo de ese ancho, o antes si el contenido no cabe: mostrar logo, acción principal cuando haya espacio y botón de menú.
- El menú móvil es desplegable bajo la cabecera o un panel temporal; no un sidebar permanente.
- Preservar los mismos enlaces y permisos; cerrar el menú al navegar y permitir uso por teclado.
- En pantallas estrechas, mover «Crear ticket» al menú si es necesario, conservando acceso claro a la acción.
- Objetivos táctiles de al menos 44 px en móvil y sin recortar etiquetas.
- No reducir texto para hacer caber artificialmente la navegación.

## 11. Pie de página

- Texto centrado y discreto, tamaño 12 px y padding vertical 20 px.
- Contenido: «© {año actual} SACOS PISCO S.A.C. | Todos los derechos reservados.»
- Color secundario con contraste suficiente en ambos temas.
- No añadir enlaces legales sin páginas reales.

## 12. Componentes y restricciones técnicas

- Reutilizar Astro, Tailwind y `@lucide/astro` ya instalados.
- Iconos de 16–20 px, grosor coherente; decorativos con `aria-hidden`, botones de solo icono con nombre accesible.
- Extraer componentes reutilizables para cabecera, navegación, cuenta, pie y secciones cuando sea útil.
- Centralizar tokens de color y evitar estilos duplicados o reglas antiguas de sidebar que sigan afectando al layout.
- Conservar autenticación, cierre de sesión, persistencia del tema, navegación y lógica de negocio existentes.
- No modificar API, SQL, infraestructura ni dependencias. No implementar módulos nuevos.

## 13. Primera entrega y verificación

Primera etapa: AppShell compartido, Inicio de los tres roles y adaptación de Mi perfil al nuevo shell. Las demás páginas deben seguir funcionando dentro del shell sin una reforma interna extensa.

1. Leer AGENTS.md, esta especificación y los componentes actuales.
2. Implementar la nueva estructura horizontal y retirar la estructura lateral anterior.
3. Aplicar la presentación a Inicio y Mi perfil conservando su funcionalidad.
4. Ejecutar `npm run check`, `npm run build` y `git diff --check`.
5. Si hay navegador y sesiones disponibles, revisar escritorio y móvil, temas claro y oscuro, menú, cuenta y cierre de sesión. No solicitar ni imprimir credenciales.
6. Probar con sesiones reales los tres roles cuando estén disponibles. Las condiciones de código no sustituyen esta prueba; declarar lo pendiente.
7. Entregar resumen de cambios, archivos modificados, resultados reales y revisiones pendientes.

Sin commit ni push. Detener la extensión visual a otras pantallas después de esta primera entrega para revisar el resultado.

## 14. Criterios de aceptación

- No aparece sidebar persistente ni queda un espacio lateral vacío.
- Se reconoce la referencia por sus dos barras superiores, logo, navegación horizontal, naranja y fondo gris.
- Todos los enlaces tienen destinos reales y respetan los permisos actuales.
- Mi cuenta abre el perfil real; los dashboards conservan sus datos y totales.
- El contenido comienza cerca de la cabecera, con márgenes consistentes y sin el gran vacío central de la referencia.
- Navegación, tema, cierre de sesión y creación de tickets siguen funcionando.
- No hay controles decorativos sin función ni módulos copiados de la imagen.
- El resultado funciona en móvil y conserva legibilidad en ambos temas.
- Check y build pasan, o se informa el error real sin afirmar validaciones no ejecutadas.
