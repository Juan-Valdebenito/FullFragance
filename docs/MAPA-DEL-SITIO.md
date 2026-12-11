# Mapa del sitio

Rutas de https://fullfragance.cl, para qué sirven y cómo las trata Google. Si agregas una página pública, súmala aquí, en `frontend/src/app/sitemap.ts` y con su `alternates.canonical`.

## Páginas públicas indexables

| Ruta | Contenido | Sitemap | Datos estructurados |
|------|-----------|---------|---------------------|
| `/` | Home: buscador, ofertas del día, categorías y cifras del catálogo en vivo | Sí | `Organization`, `WebSite` (todas las páginas) |
| `/dashboard` | Catálogo y comparador con filtros. Las variantes con `?q=`, `?brand=`, etc. apuntan su canónica a `/dashboard` | Sí | — |
| `/perfumes/[id]` | Ficha de un perfume con precios por tienda | Sólo si está en 3+ tiendas | `Product`, `BreadcrumbList` |
| `/ofertas` | Ofertas de hoy (mayor ahorro entre tiendas) e índice de fechas de ofertas | Sí | `BreadcrumbList` |
| `/ofertas/[slug]` | Landing por fecha comercial (navidad, black-friday, cyberday, cyber-monday, dia-de-la-madre, dia-del-padre, san-valentin), definida en `frontend/src/features/campaigns/campaigns.ts`. URL fija todo el año; el año del título se calcula solo | Sí (prioridad 0.9 si está activa) | `BreadcrumbList`, `FAQPage`, `ItemList` |
| `/guias` | Índice de guías | Sí | — |
| `/guias/[slug]` | Guía editorial con perfumes en vivo | Sí | `Article`, `BreadcrumbList` |
| `/como-comparamos` | Metodología: tiendas, agrupación, orden | Sí | — |
| `/sobre-nosotros` | Equipo, historia, financiamiento y contacto | Sí | — |
| `/politica-de-datos` | Privacidad y cookies publicitarias (AdSense) | Sí | — |
| `/politica-de-uso` | Condiciones de uso | Sí | — |

Las fichas con menos de tres tiendas responden con `noindex, follow`: siguen enlazadas y funcionan normalmente, pero el índice público se concentra en comparaciones sustanciales. Esas páginas tampoco muestran anuncios. Un id que ya no existe responde 404.

## Páginas de cuenta (no se indexan)

Bloqueadas en `robots.txt`:

| Ruta | Contenido |
|------|-----------|
| `/login`, `/registro` | Acceso y creación de cuenta |
| `/perfil` | Datos de la cuenta y contraseña |
| `/favoritos` | Perfumes guardados |
| `/test` | Test olfativo |
| `/recomendaciones` | Recomendaciones según el test y los favoritos |

## Administración (no se indexa)

Bloqueado en `robots.txt` y protegido por rol de administrador:

| Ruta | Contenido |
|------|-----------|
| `/admin` | Resumen |
| `/admin/catalogo` | Revisión del catálogo |
| `/admin/sincronizacion` | Ejecutar la sincronización de tiendas |
| `/admin/monitoreo` | Métricas e ingresos |
| `/admin/login` | Acceso del administrador |

## Archivos generados

| Ruta | Origen |
|------|--------|
| `/sitemap.xml` | `frontend/src/app/sitemap.ts` (se regenera cada hora) |
| `/robots.txt` | `frontend/src/app/robots.ts` |
| `/opengraph-image`, `/twitter-image` | Imagen por defecto al compartir en redes |
| `/ads.txt` | `frontend/public/ads.txt` (AdSense) |
| `/google*.html` | Verificación de Search Console |

## Dominios

- `fullfragance.cl` es el dominio principal.
- `www.fullfragance.cl` redirige con 308 al principal (`frontend/next.config.ts`).
- La URL `*.vercel.app` sigue respondiendo, pero todas las canónicas apuntan a `fullfragance.cl`.

## Sección de dupes (sin URL propia)

La ficha incorpora inspiraciones y alternativas editoriales, con enlaces recíprocos, notas curadas compartidas, fuente y precios vigentes. Se renderiza en el servidor y añade `isSimilarTo` al `Product` existente. No modifica canonical, sitemap ni el umbral de indexación de 3 tiendas. No publica porcentajes ni bandas de similitud.
