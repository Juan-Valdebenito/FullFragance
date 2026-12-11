# Dupes editoriales v1

La ficha muestra relaciones recíprocas entre productos del catálogo, sin porcentaje ni bandas de similitud. El dato se atribuye a la tienda o a FullFragance cuando el admin lo verifica. Las notas compartidas se calculan al leer y sólo si ambos productos tienen `notesInferred === false`; no se guardan intersecciones que puedan quedar obsoletas.

## Datos y semilla

Se usa una clave `dupe:<id>` por relación en `app_metadata`, siguiendo el repositorio de afiliados. No requiere migración. `backend/src/data/dupes/seed.json` es una semilla de lectura; **cargarla no escribe en la base de datos**. El admin guarda reemplazos individuales, incluidos los pares desactivados, que prevalecen sobre la semilla. Para este volumen no hace falta una tabla nueva.

El snapshot público consultado el 10 de diciembre de 2026 (Chile; 11 de diciembre UTC) contiene 3.687 productos. El generador encontró 355 referencias en 346 productos del segmento árabe y sembró **122 pares, 76 originales, 122 dupes**, todos con `source: "tienda"`, `verified: false` y fechas de creación/actualización. El catálogo y el criterio exacto difieren de la estimación de 89 pares del informe anterior; no se reprodujo una cifra histórica artificialmente.

Sólo se siembran coincidencias completas de marca y modelo, respetando concentración y género declarados. Los tamaños equivalentes priorizan la ficha con más tiendas. Perfiles base sin ficha pública, coincidencias parciales y referencias múltiples quedan para revisión. La confianza documentada mide el emparejamiento de nombres, no el parecido olfativo. La tienda puede equivocarse: ningún par automático queda marcado como verificado.

La lista completa está en [dupes-candidatos.md](dupes-candidatos.md). El informe original se conserva en [investigacion-dupes.md](investigacion-dupes.md). No se consultó ni se copió información de Fragrantica.

Regeneración a partir de un archivo local con el array de productos (o `{ products: [...] }`):

```sh
node backend/scripts/generate-dupes.js /ruta/catalogo.json
```

El comando actualiza únicamente la semilla y el documento de candidatos. Debe usarse un snapshot completo de `/api/products` que incluya nombres, marcas, descripciones, notas y aliases, sin credenciales.

## API y administración

- `GET /api/catalog/dupes/:productId`: público, acepta aliases; devuelve `inspirations` y `alternatives`, con notas compartidas y precio vigente. Un ID inexistente responde 404; un producto sin relaciones devuelve arrays vacíos.
- `GET /api/dupes`: listado completo, protegido por `requireAdmin`.
- `POST /api/dupes`: agrega un par con `originalProductId`, `dupeProductId`, `source`, `verified` y `active`.
- `PUT /api/dupes/:id`: edita, verifica o desactiva; valida productos distintos y evita duplicados incluso por aliases. Permite desactivar una relación retirada del catálogo sin tener que reasignarla.

Las escrituras resuelven los IDs canónicos; las lecturas resuelven otra vez ambos extremos para tolerar cambios de representante. Los precios salen en un batch del índice existente, nunca de `basePrice`. Sólo cuentan ofertas con stock y precio positivo, con una tienda por ID. Se oculta toda relación cuyo dupe esté agotado o cuyo extremo haya salido del índice público. Si el original sigue en el índice pero está agotado, su enlace funciona y el bloque muestra «Sin precio disponible», sin ahorro inventado.

La pantalla `/admin/dupes` busca ambos productos por marca, nombre, volumen o ID. El mismo formulario edita los productos, marca verificación y activa/desactiva. Usa el proxy de sesión HttpOnly y las protecciones CSRF existentes. Las respuestas de dupes no se cachean para que las ediciones se vean en la siguiente visita.

## Render y SEO

La página pide el detalle y los dupes en paralelo en el servidor; un fallo del endpoint opcional oculta el panel sin romper el detalle. El respaldo de carga del navegador también recupera las relaciones. `ProductDetail` recibe las relaciones en sus datos iniciales, y el `Product` existente agrega `isSimilarTo` con enlaces canónicos. No cambia el sitemap ni la regla de indexación de 3 tiendas.

El ahorro se expresa en CLP frente al mejor precio disponible del original; las presentaciones se muestran en cada fila cuando están disponibles. Son precios de las presentaciones enlazadas, sin normalización por ml. Los enlaces del panel son internos y no necesitan eventos de salida nuevos.

## Verificación local

```sh
npm ci --prefix backend
npm ci --prefix frontend
npm test --prefix backend
npm test --prefix frontend
npm run lint --prefix frontend
npm run build --prefix frontend
```

Resultado: 240 pruebas backend y 26 frontend, lint y build correctos. Las pruebas cubren aliases, autorización, notas inferidas, agotados, precios por tienda, guardado/edición/desactivación inmediata, reemplazos de semilla, extracción conservadora, CSRF y render inicial/vacío. Se comprobó con `curl` que ambas fichas incluyen el panel y JSON-LD válido con `isSimilarTo` en el HTML inicial.

Para reproducir las fichas con datos locales, sin ninguna conexión SQL ni scraper:

```sh
node backend/scripts/preview-dupes.js
NEXT_PUBLIC_API_URL=http://127.0.0.1:3100/api npm run dev --prefix frontend -- -p 3101
```

- Original: `http://localhost:3101/perfumes/falabella-50190732`.
- Dupe: `http://localhost:3101/perfumes/silk-armf22`.

El servidor de muestra sustituye todo acceso SQL por memoria antes de cargar la app y usa sólo `backend/test/fixtures/dupes-preview.json`. No inicia los jobs de producción ni persiste cambios. Las imágenes siguen sus URLs públicas de tienda.

Capturas finales con Chromium local, después de inspeccionar con Orca (las capturas móviles de Orca fallaban por timeout): escritorio a 1440 px en tema claro y móvil a 390 px en tema oscuro, sin desbordamiento horizontal.

- [Original escritorio](screenshots/dupes/original-desktop.png)
- [Original móvil](screenshots/dupes/original-mobile.png)
- [Dupe escritorio](screenshots/dupes/dupe-desktop.png)
- [Dupe móvil](screenshots/dupes/dupe-mobile.png)

No se escribió en la base de datos de producción, no se aplicaron migraciones y no se publicó la rama.
