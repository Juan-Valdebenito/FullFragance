# Ofertas propias: fase 1 en observación

El detector no publica candidatos en Telegram ni en el catálogo web. La búsqueda interactiva de Telegram y el endpoint específico para NichoBot sí pueden consultar singles del inventario. `CATALOG_MIN_STORES`, el matching, el catálogo web y sus endpoints mantienen su comportamiento. La captura trabaja por página, en lotes de hasta 250, y conserva también los perfumes sin match. No realiza solicitudes adicionales por producto ni crea otro merge en memoria.

## Datos y ciclo de vida

La migración idempotente `backend/scripts/migrations/002-own-offers.sql` se ejecuta al inicializar PostgreSQL con el mismo mecanismo de migración existente. No se necesita ejecutar scripts locales contra producción.

`003-own-history-search.sql` expande el esquema con `observation_origin`, un nombre normalizado generado y su índice GIN trigram (`pg_trgm`). No borra datos; para volver a la versión anterior se puede dejar la expansión instalada. El backfill es aditivo y nunca reemplaza observaciones nativas.

| Tabla nueva | Propósito | Tamaño orientativo con índices |
| --- | --- | --- |
| `own_perfume_inventory` | Último estado elegible por tienda/SKU; URL, imagen, volumen, concentración, precios, procedencia, condición y primera/última fecha | 15.000 filas: ~5,3 MiB |
| `own_price_daily` | Una observación por tienda/SKU/día, independiente del matching | 450.000 filas (15k × 30): ~51,4 MiB |
| `own_offer_candidates` | Eventos deduplicados por tienda/SKU/precio; referencia histórica, estado y revisión | Hasta 15.000 eventos en el ejemplo: ~2,6 MiB; crece con precios nuevos |
| `own_offer_runs` | Métricas y estado por ejecución/tienda | Cientos de filas/mes; normalmente <1 MiB inicialmente |
| `own_offer_stage` | Filas compactas temporales por ejecución/SKU; incluye motivos de exclusión | Vacía al finalizar; reserva de varios MiB durante scrapes, según tienda |

Se midió el ejemplo sintético en PostgreSQL 18 local, sin conectarse a Neon: ~59,2 MiB entre inventario, historial y 15k candidatos. Presupuestar **80–150 MiB** adicionales inicialmente por variación de textos, staging concurrente, TOAST, actualizaciones, índices y espacio pendiente de autovacuum. Es capacidad orientativa, no una medición de producción ni del uso de RAM en Render. Medir `pg_total_relation_size` y duración real después de desplegar; el catálogo existente ocupa espacio adicional.

Cada página reemplaza sus SKUs repetidos en staging. Sólo después de terminar scrape y persistencia del comparador, una transacción promueve el inventario, detecta candidatos, actualiza el historial y registra métricas. Un fallo conserva la última observación exitosa y limpia staging. Restos de staging tras un reinicio se eliminan al arrancar otro run si tienen más de un día. El inventario ausente o excluido en el último run exitoso queda no disponible; `first_seen_at` no se reinicia.

Los días se asignan al iniciar el run en `America/Santiago`. Se conservan exactamente 30 fechas diarias, hoy incluido, mediante purge global al finalizar cada sync exitoso. La detección se hace antes del purge y de escribir hoy, y usa hasta 30 días anteriores; no existe un TTL autónomo cuando ninguna tienda logra sincronizar. Las tablas antiguas y los datos de matching de singles siguen su ciclo actual.

## Referencias y reglas

- Shopify conserva el compare-at de la variante elegida. Dreams y UCP distinguen referencias de variante de fallbacks a mínimos globales/producto; estos últimos no se aceptan como antes verificado.
- ABC/Hites usan `normalPrice`; Paris conserva `regular` en las mismas unidades CLP del precio actual. Ripley conserva Normal/Internet si vienen en la tarjeta o en el HTML que ya se recibe. No se prometen referencias para todos los SKUs ni se solicitan detalles para completarlas.
- Preunic conserva `cardPrice` como referencia **no verificada**, aunque pueda ser mayor al precio vigente. No produce candidatos basados en ella.
- Falabella toma el precio tachado y distingue modalidad CMR del precio seleccionado. Las observaciones históricas nativas sólo se comparan con la misma condición de precio. El historial legado sin modalidad puede usarse para precios actuales `internet`/`unknown`; no valida precios `card_only`. Su procedencia queda marcada explícitamente como `backfill`.
- Se excluyen sets/kits, corporales, muestras/decants, minis y volúmenes inferiores a 30 ml, testers y recargas, monedas distintas de CLP y precios simulados. Se reutilizan firmas del matcher; testers y recargas se cuentan por separado en motivos de exclusión. Concentración o volumen desconocidos no impiden por sí solos capturar un perfume del scraper.
- Anunciado: disponible, precio positivo, referencia aceptada y `P × 2 <= list_price`. Validado: además siete fechas previas comprables y `P × 2 <= mínimo previo`. Hoy queda excluido incluso con varios runs en el día. No se usan porcentajes del badge. Una referencia inflada sin caída histórica suficiente queda `announced_unvalidated`.
- Caídas estrictamente superiores al 80% tienen `review_required=true`, incluso si cumplen validación. El precio anunciado y el mínimo previo permanecen separados. La validación sólo describe el historial observado; no reconstruye precios intradía ni datos perdidos anteriormente.
- El mismo tienda/SKU/precio conserva `first_detected_at`; ejecuciones repetidas refrescan evidencia y estado sin contarlo como nuevo. Un descuento sostenido puede dejar de validar cuando entra en el mínimo previo.

## Consultar después de desplegar

1. Iniciar sesión administrativa y completar MFA como de costumbre.
2. Abrir **`/session-api/scrapers/own-offers/observations`** en el mismo dominio del frontend. El proxy existente envía la sesión HttpOnly al backend; no se necesita copiar tokens. Alternativamente, GET backend `/api/scrapers/own-offers/observations` con su autenticación administrativa existente.
3. Revisar `dailyCounts` (último run exitoso de cada tienda/día; `new_candidates` suma las novedades de todos los runs exitosos de ese día), `runs` (últimos 1.000 runs de 30 días, incluidos fallidos) y `validatedCandidates` (hasta 200 candidatos frescos del último run exitoso de hoy por tienda, con condiciones y flag de revisión). Días sin sync exitoso no tienen conteo diario.

Cada run registra `scanned`, `unique_skus` de los productos entregados por el scraper antes de elegibilidad, `eligible`, `with_list_price` (incluye referencias no verificadas), `announced`, `validated`, `new_candidates` y exclusiones. `scanned` puede incluir tarjetas rechazadas por el propio scraper, para las que no existe SKU normalizado en esta fase. Los SKUs con siete fechas comprables previas pueden validar desde el primer sync gracias al backfill; los singles sin historial deben madurar desde deploy.

La API usa `requireAdmin`, incluyendo sesión vigente y MFA; no es una API pública ni un enlace de ofertas. Para ver datos se necesita que el cron existente esté habilitado o ejecutar una sincronización desde el admin desplegado. El cron interno depende de que Render esté despierto.

## Recuperación del historial existente

Al comenzar cada sync de tienda, **antes de que el reemplazo/poda del catálogo pueda borrar historial**, se copian los últimos 30 slots diarios de `price_history` hacia `own_price_daily`, por source/SKU y sólo con moneda CLP y precio positivo. Los datos de disponibilidad se preservan. `list_price=NULL`, `price_condition='unknown'` y `observation_origin='backfill'`: no se inventa un precio normal ni modalidad histórica. `ON CONFLICT DO NOTHING` hace el paso idempotente y protege datos nativos. Al observar de nuevo hoy, el upsert marca `observation_origin='scrape'`.

También existe `node backend/scripts/backfill-own-history.js [source]` para repetirlo explícitamente desde el entorno de despliegue; sin source cubre todas las tiendas. No ejecutarlo localmente con credenciales de producción. No se requiere esperar 30 días: bastan siete fechas previas comprables y las otras condiciones del detector. El precio de lista actual sigue teniendo que ser aceptado; una referencia inflada sola no valida.

**Medición real, sólo lectura, 25 de diciembre de 2026:** `price_history` contiene **12.387 pares tienda/SKU**, **232.850 observaciones** en los slots del 26 de noviembre al 24 de diciembre, y **7.385 pares con al menos siete días previos disponibles**. La última fecha observada en esta medición es el 22 de diciembre. Son registros legados, no una cuenta de perfumes actualmente elegibles ni una predicción de candidatos; Ripley no tiene historial en esta ventana.

| Fuente | SKUs con historial | Observaciones | SKUs con ≥7 días comprables | Rango de días por SKU |
| --- | ---: | ---: | ---: | --- |
| ABC | 303 | 6.811 | 248 | 1–27 |
| Alisha | 1.149 | 22.273 | 914 | 1–27 |
| Avinari | 503 | 5.245 | 383 | 1–14 |
| Cosmetic | 956 | 14.173 | 650 | 1–27 |
| Dreams | 607 | 11.064 | 524 | 1–27 |
| Elite | 1.268 | 17.211 | 544 | 1–18 |
| Falabella | 1.394 | 22.556 | 962 | 1–26 |
| Hites | 338 | 7.456 | 306 | 1–26 |
| Le Paris | 238 | 5.826 | 83 | 1–27 |
| L'Odoro | 1.768 | 41.002 | 727 | 1–27 |
| Paris | 1.687 | 26.786 | 1.236 | 1–26 |
| Preunic | 129 | 1.794 | 108 | 1–16 |
| Silk | 2.047 | 50.653 | 700 | 1–27 |

Ejemplos concretos: ABC `10564409`, `10726107` y `10970873` tienen cada uno 27 días disponibles, del 26 de noviembre al 22 de diciembre. El detalle por source/SKU y número de días puede consultarse, con sesión admin y MFA, en **`/session-api/scrapers/own-offers/history?source=abc-cl&limit=100&offset=0`** (backend `/api/scrapers/own-offers/history`). Devuelve `summary` por tienda y `skus` paginados con `days`, `purchasable_days`, `first_day`, `last_day` y `total_skus`; límite máximo 200. El diagnóstico consulta el historial legado previo a hoy, sin escribirlo.

Los singles podados habían perdido su historial porque se eliminaba: esos días no se pueden recuperar ni inferir. Para ellos la historia comienza desde deploy, aunque otros SKUs ya puedan validar inmediatamente.

## Búsqueda mixta de Telegram y NichoBot

`/buscar`, `/precio` y texto libre usan la función compartida `telegramCatalog.search`, con comparables primero en su orden actual. Los slots restantes se completan desde inventario con precio positivo, priorizando stock disponible; también se pueden encontrar perfumes sin stock, rotulados como tales. Se excluyen source/SKU presentes en el catálogo y equivalentes a resultados comparables ya encontrados. La consulta SQL busca sobre `search_name`, sin acentos ni puntuación, mediante `LIKE` parametrizado y el índice trigram; lee como máximo 20 filas, sin cargar ni fusionar todo el inventario. Telegram mantiene hasta cinco resultados en `/buscar` y uno en `/precio`.

Los comparables conservan su enlace FullFragance y Mercado Libre primero en la lista de tiendas. Cada single muestra nombre limpio, tienda, precio, normal/referencia, porcentaje **anunciado** si la referencia es aceptada, condición de pago y foto cuando existe. El botón lleva directamente a `product_url`. Si la foto falla, se conserva el resultado como texto. Una referencia no verificada, como Preunic, no se rotula normal ni genera porcentaje.

Los UTM son parámetros de la función compartida: Telegram usa `telegram/bot`; NichoBot usa `fullfragance/nichobot`. Sólo se añaden a enlaces HTTPS simples del host conocido de la tienda, sin query, fragmento, puerto ni credenciales. URLs firmadas/con query y otros hosts HTTP(S) se conservan sin modificaciones; protocolos inseguros no generan enlace. `/top`, `/nuevas` y la publicación diaria mantienen su comportamiento anterior.

### Endpoint público para NichoBot

**GET `/api/assistant/search?q=Lattafa&limit=5`** usa exactamente la misma función y ranking que Telegram. Queda bajo el rate limiter público normal; no requiere sesión. `q` debe ser un string que, recortado, tenga 2–200 caracteres y al menos dos caracteres normalizados de búsqueda. `limit` es un entero positivo, por defecto 5 y máximo 10. Parámetros inválidos devuelven 400; sin coincidencias devuelve **200 con `[]`**. No modifica `/api/catalog/search`, `/api/products` ni los lectores del catálogo web.

La respuesta es una lista heterogénea. `catalog` mantiene exactamente la estructura `Comparison` de `CatalogSearchResult.items` usada por el frontend, agregando sólo `type`; `store` es una ficha independiente:

```json
[
  {
    "type": "catalog",
    "product": { "id": "lattafa-yara-100", "name": "Yara", "brand": "Lattafa", "unit": "100 ml" },
    "prices": [{ "storeName": "Silk", "price": 24990, "available": true }],
    "minPrice": 24990,
    "maxPrice": 39990
  },
  {
    "type": "store",
    "name": "Lattafa Eclaire · EDP 100 ml",
    "brand": "Lattafa",
    "store": "Alisha Perfumes",
    "price": 29990,
    "list_price": 59990,
    "discount_pct": 50,
    "image_url": "https://alishaperfumes.cl/eclaire.jpg",
    "product_url": "https://alishaperfumes.cl/products/eclaire-100?utm_source=fullfragance&utm_medium=nichobot",
    "price_condition": "internet",
    "list_price_verified": true,
    "available": true
  }
]
```

El objeto `product` de catálogo y sus demás campos se preservan completos; arriba se abreviaron a modo de ejemplo. `list_price`, `image_url` y `product_url` pueden ser `null`. `discount_pct` es `null` si no hay rebaja o la referencia es no verificada; el valor calculado no afirma validación histórica. El consumidor puede construir la ficha FullFragance con `product.id` para `catalog`; para `store` usa el `product_url` directo recibido y no debe inventar una ficha del sitio.

Ejemplo de salida de `/buscar Lattafa`, generado con fixtures locales y sin enviar mensajes reales:

> 🔎 Resultado de tu búsqueda<br>
> **Lattafa Yara · EDP 100 ml**<br>
> $24.990 en Silk<br>
> Ahorras $15.000 · -38% · 2 tiendas<br>
> 🛒 Mercado Libre: Ver precio · [Ver en FullFragance](https://fullfragance.cl/perfumes/lattafa-yara-100?utm_source=telegram&utm_medium=bot)<br>
> 🏪 Silk: $24.990<br>
> 🏪 Alisha: $39.990

> 📷 Foto de Eclaire adjunta<br>
> 🔎 Resultado de tu búsqueda<br>
> **Lattafa Eclaire · EDP 100 ml**<br>
> $29.990 en Alisha Perfumes<br>
> Normal: $59.990 · -50% anunciado<br>
> Disponible en una tienda<br>
> [Ver en Alisha Perfumes](https://alishaperfumes.cl/products/eclaire-100?utm_source=telegram&utm_medium=bot)

## Validación y fase 2

Tests de normalización, clasificación, API protegida y ciclo SQL real contra PostgreSQL local. Para repetir la prueba SQL: `OWN_OFFERS_TEST_DATABASE_URL=postgres://usuario@127.0.0.1:puerto/base node --test backend/test/ownOffersPostgres.test.js`; rechaza hosts remotos y crea/elimina un esquema aislado. La suite normal la omite si no se define esa variable.

Tras 2–4 semanas, revisar cobertura de referencias, maduración histórica de singles, cero-ofertas, tiempos por tienda, espacio Neon y memoria Render. Para fase 2 quedan verificación comercial de Preunic y modalidades desconocidas, política de revisión de extremos, caducidad/publicación automática de ofertas, idempotencia de Telegram y eventualmente una landing con historial. No se publican candidatos del detector; la nueva exposición pública está limitada a la búsqueda interactiva de Telegram/NichoBot. Candidatos históricos y métricas de runs se conservan; definir archivo/retención de esos eventos si el volumen crece.
