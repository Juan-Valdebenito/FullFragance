# Cobertura del catálogo Avinari por UCP

Verificación de sólo lectura del 9 de diciembre de 2026 contra
`https://avinari.myshopify.com/api/ucp/mcp`. No se consultaron fichas HTML,
se resolvieron desafíos antibot ni se escribió en la base de datos.

## Por qué 99 no es el total

La búsqueda vacía con la categoría Shopify
`gid://shopify/TaxonomyCategory/hb-3-2-8` y `available:false` devolvió
248 productos con `limit:250`, pero `has_next_page:false` y ningún cursor.
El resultado anterior de 99 con `limit:100` tampoco era un catálogo completo.
Omitir `available` devolvió las mismas 248 fichas; las 248 tenían alguna
variante disponible. Cambiar la consulta a `*` devolvió 247 sin cursor.

El sitemap público tenía 762 URLs. Una búsqueda con OR de los primeros
250 handles resolvió exactamente esas 250 fichas, incluidas 161 ausentes de
la búsqueda vacía. De esas 250 fichas, 248 eran Fragancias y dos pertenecían
a otras categorías. Las fragancias adicionales están en la misma familia
`hb-3-2-8`, incluido el padre y los descendientes `-1`, `-2`, `-3`, `-4` y
`-7`; no hace falta ampliar a familias ajenas.

Estos resultados prueban una limitación de cobertura/paginación de la
búsqueda del servicio, no un total de sólo 99 fragancias. No permiten
determinar su implementación interna. La disponibilidad no explicó la
diferencia en la comparación realizada.

## Resultado del recorrido completo

El verificador terminó a las `2026-12-09T23:24:06Z`: **754 productos
Fragancias distintos y 748 SKU únicos**, sobre 762 URLs. La importación
existente agrupa por SKU; 748 es el total previo al filtro compartido de
tiendas. La expectativa aproximada de 740 está cerca de ese total, pero
no era un recuento actual del catálogo. No hubo errores, HTTP 429 ni fichas
sin resolver; todas las variantes seleccionadas resultaron disponibles.

Se descartaron ocho fichas por la taxonomía que devuelve UCP: una de
audífonos, una de loción corporal, cinco con categoría `na` y una sin
categoría. Algunas tienen nombres de perfume, pero se mantiene el filtro
oficial solicitado. Las búsquedas agrupadas devolvieron también estas
fichas pese al filtro de categoría enviado: el filtro local es necesario.
Los lotes conservaron 248, 248, 246 y 12 fragancias respectivamente.
Las 754 fichas tienen marca y precio normalizados; una no tiene imagen
normalizada. No se fabrican imágenes ni se amplía la clasificación por nombre.

Se usaron seis solicitudes en 5 minutos y 6 segundos, espaciadas al menos
61 segundos: dos GET de sitemap y cuatro POST UCP. La investigación previa
usó siete solicitudes adicionales (cinco UCP y dos GET de sitemap), también
espaciadas; la verificación completa se ejecutó una sola vez.

## Estrategia y reanudación

Se conserva el sitemap para cubrir las fichas que la búsqueda vacía omite.
Cada lote combina hasta 250 términos `handle:...` mediante OR, aplica la
categoría raíz, `available:false` y `pagination.limit:250`. Se siguen los
cursores opacos mientras `has_next_page` sea verdadero y se rechazan
cursores ausentes o repetidos. También se comprueba la categoría localmente.
No se hacen solicitudes de detalle por producto. `lookup_catalog` admite
como máximo diez IDs y el sitemap sólo aporta URLs; las búsquedas agrupadas
resuelven los handles directamente con menos solicitudes.

Con 762 URLs y sin páginas adicionales ni reintentos: dos GET de sitemap
y cuatro POST UCP, **seis solicitudes por sincronización**, frente a unas
768 anteriormente. Las pausas por defecto son de 60–65 segundos y se
respeta `Retry-After`, tanto en UCP como en los sitemaps.

El verificador guarda cada resultado y el próximo instante permitido tras
un 429. Al reanudar, consulta sólo los handles pendientes. Los checkpoints
v1 conservan sus resultados y se reagrupan de lotes de 24 a 250; el formato
nuevo es v2. Un handle no devuelto tras agotar los cursores se registra como
«Sin coincidencia UCP en Fragancias», sin inventar su categoría.

```sh
cd backend
node scripts/verify-avinari.js --count-only /tmp/avinari-checkpoint.json
```

El verificador siempre es de sólo lectura y no importa módulos de base de
datos. Repetir el comando reanuda el mismo snapshot. El total obtenido se
refiere a las fragancias que UCP devuelve para las URLs públicas del sitemap
en ese momento, no a productos ocultos o sin publicar.

Referencia de parámetros y cursores:
[Shopify Storefront Catalog MCP](https://shopify.dev/docs/agents/catalog/storefront-catalog).
