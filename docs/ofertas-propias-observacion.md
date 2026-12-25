# Ofertas propias: fase 1 en observación

No publica en Telegram ni en el catálogo web. `CATALOG_MIN_STORES` y el matching mantienen su comportamiento. La nueva captura trabaja por página, en lotes de hasta 250, y conserva también los perfumes sin match. No realiza solicitudes adicionales por producto ni crea otro merge en memoria.

## Datos y ciclo de vida

La migración idempotente `backend/scripts/migrations/002-own-offers.sql` se ejecuta al inicializar PostgreSQL con el mismo mecanismo de migración existente. No se necesita ejecutar scripts locales contra producción.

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
- Falabella toma el precio tachado y distingue modalidad CMR del precio seleccionado. Las observaciones históricas sólo se comparan con la misma condición de precio. Las condiciones no conocidas se guardan como `unknown`.
- Se excluyen sets/kits, corporales, muestras/decants, minis y volúmenes inferiores a 30 ml, testers y recargas, monedas distintas de CLP y precios simulados. Se reutilizan firmas del matcher; testers y recargas se cuentan por separado en motivos de exclusión. Concentración o volumen desconocidos no impiden por sí solos capturar un perfume del scraper.
- Anunciado: disponible, precio positivo, referencia aceptada y `P × 2 <= list_price`. Validado: además siete fechas previas comprables y `P × 2 <= mínimo previo`. Hoy queda excluido incluso con varios runs en el día. No se usan porcentajes del badge. Una referencia inflada sin caída histórica suficiente queda `announced_unvalidated`.
- Caídas estrictamente superiores al 80% tienen `review_required=true`, incluso si cumplen validación. El precio anunciado y el mínimo previo permanecen separados. La validación sólo describe el historial observado; no reconstruye precios intradía ni datos perdidos anteriormente.
- El mismo tienda/SKU/precio conserva `first_detected_at`; ejecuciones repetidas refrescan evidencia y estado sin contarlo como nuevo. Un descuento sostenido puede dejar de validar cuando entra en el mínimo previo.

## Consultar después de desplegar

1. Iniciar sesión administrativa y completar MFA como de costumbre.
2. Abrir **`/session-api/scrapers/own-offers/observations`** en el mismo dominio del frontend. El proxy existente envía la sesión HttpOnly al backend; no se necesita copiar tokens. Alternativamente, GET backend `/api/scrapers/own-offers/observations` con su autenticación administrativa existente.
3. Revisar `dailyCounts` (último run exitoso de cada tienda/día; `new_candidates` suma las novedades de todos los runs exitosos de ese día), `runs` (últimos 1.000 runs de 30 días, incluidos fallidos) y `validatedCandidates` (hasta 200 candidatos frescos del último run exitoso de hoy por tienda, con condiciones y flag de revisión). Días sin sync exitoso no tienen conteo diario.

Cada run registra `scanned`, `unique_skus` de los productos entregados por el scraper antes de elegibilidad, `eligible`, `with_list_price` (incluye referencias no verificadas), `announced`, `validated`, `new_candidates` y exclusiones. `scanned` puede incluir tarjetas rechazadas por el propio scraper, para las que no existe SKU normalizado en esta fase. Durante el arranque es normal tener cero validados: no se importa retrospectivamente el historial incompleto del comparador.

La API usa `requireAdmin`, incluyendo sesión vigente y MFA; no es una API pública ni un enlace de ofertas. Para ver datos se necesita que el cron existente esté habilitado o ejecutar una sincronización desde el admin desplegado. El cron interno depende de que Render esté despierto.

## Validación y fase 2

Tests de normalización, clasificación, API protegida y ciclo SQL real contra PostgreSQL local. Para repetir la prueba SQL: `OWN_OFFERS_TEST_DATABASE_URL=postgres://usuario@127.0.0.1:puerto/base node --test backend/test/ownOffersPostgres.test.js`; rechaza hosts remotos y crea/elimina un esquema aislado. La suite normal la omite si no se define esa variable.

Tras 2–4 semanas, revisar cobertura de referencias, maduración histórica, cero-ofertas, tiempos por tienda, espacio Neon y memoria Render. Para fase 2 quedan verificación comercial de Preunic y modalidades desconocidas, política de revisión de extremos, caducidad/publicación, idempotencia de Telegram, enlaces directos y eventualmente una landing con historial. No hay envío, endpoint público ni cambio del bot en esta fase. Candidatos históricos y métricas de runs se conservan; definir archivo/retención de esos eventos si el volumen crece.
