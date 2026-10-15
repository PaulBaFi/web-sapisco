# Auditoría de dependencias

## Alcance y fecha de revisión

Se ejecutó `npm audit` por separado en la raíz, `services/tickets` y
`services/reports`. No se ejecutó `npm audit fix --force`, no se probaron
conexiones contra producción y no se cambiaron funcionalidades.

## Hallazgos iniciales

La auditoría inicial de la raíz reportó **3 vulnerabilidades altas**, todas en
la misma cadena:

| Paquete | Tipo | Severidad | Impacto | Versión corregida disponible |
| --- | --- | --- | --- | --- |
| `@astrojs/vercel@11.0.12` | Directa | Alta | Adaptador SSR de Vercel; participa en el build y en el artefacto SSR de producción | npm ofrecía `8.0.4`, pero es un cambio mayor no compatible demostrado |
| `@vercel/routing-utils@6.6.0` | Transitiva de `@astrojs/vercel` | Alta | Utilidad de routing usada por la cadena SSR/build | No se cambió el paquete; se corrigió su dependencia vulnerable mediante override |
| `path-to-regexp@6.1.0` | Transitiva de `@vercel/routing-utils` | Alta | Expresiones regulares con backtracking; riesgo de consumo excesivo de CPU (ReDoS) en rutas que procesen entradas afectadas | `6.3.0` |

El aviso corresponde a `GHSA-9wv6-86v2-598j`, con CVSS 7.5 según npm.
El impacto de `path-to-regexp` puede alcanzar el runtime SSR dependiendo de
las rutas procesadas, y también forma parte de la cadena que empaqueta el
adaptador durante el build. No se afirmó explotación en este sistema.

## Corrección aplicada

Se conservó `@astrojs/vercel@11.0.12`, porque la corrección automática de npm
solo ofrecía bajar a `8.0.4` y no había evidencia de una regresión SSR resuelta
para justificar ese cambio mayor. En su lugar, `package.json` fija este
override compatible:

```json
"overrides": {
  "@vercel/routing-utils": {
    "path-to-regexp": "6.3.0"
  }
}
```

`package-lock.json` refleja el cambio de `6.1.0` a `6.3.0`. La versión
`6.3.0` mantiene la misma línea mayor y es la versión corregida indicada por
el rango del aviso; npm confirmó el árbol como `path-to-regexp@6.3.0
overridden`.

## Resultado de las comprobaciones

- Raíz, después de la corrección: `npm audit` → **0 vulnerabilidades**.
- `services/tickets`: `npm audit --audit-level=high` → **0 vulnerabilidades**.
- `services/reports`: `npm audit --audit-level=high` → **0 vulnerabilidades**.
- Instalación limpia de la raíz con `npm ci --include=optional`: auditoría sin
  vulnerabilidades.
- `npm run check` de Astro: 0 errores, 0 advertencias, 0 hints.
- `npm run build` de Astro SSR: correcto con `@astrojs/vercel`.
- El módulo generado en
  `.vercel/output/functions/_render.func/dist/server/entry.mjs` cargó
  correctamente con Node.js.

Las comprobaciones usaron placeholders locales cuando el build los necesitó;
no validan conexiones con Supabase, Vercel ni APIs de producción.

## Pendientes y límites

- Mantener el override hasta que una versión compatible de
  `@astrojs/vercel`/`@vercel/routing-utils` resuelva la cadena sin downgrade o
  el proyecto pueda validar una actualización mayor con pruebas SSR completas.
- Revisar periódicamente `npm audit` y las notas de seguridad de Astro/Vercel.
- La auditoría de npm no sustituye revisión de configuración, rutas, límites
  de entrada ni pruebas de seguridad en un entorno aislado.
