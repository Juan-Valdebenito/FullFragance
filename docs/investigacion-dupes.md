# Investigación: sección de dupes en la ficha de perfume

**Fecha:** 9 de diciembre de 2026  
**Rama:** `BenjaminCantero/investigar-dupes`  
**Alcance:** investigación de solo lectura. No se modificó código, no se ejecutaron migraciones, no se escribió en la base de datos y no se hizo commit.  
**Datos:** API pública de producción (`https://fullfragance-backend.onrender.com/api`), consultada el 9 de diciembre de 2026. Los números pueden variar con la próxima sincronización.

---

## 0. Resumen ejecutivo

La idea es viable, pero **el porcentaje de similitud no está listo para mostrarse como un dato confiable con los datos actuales**. La recomendación es lanzar primero una sección editorial de **“Inspirado en” / “Alternativas”**, con la relación, las notas en común, la fuente del dato y el mejor precio interno; dejar el porcentaje para una segunda fase, después de calibrarlo con pares etiquetados y pirámides completas.

Lo que ya existe y se puede reutilizar:

- Catálogo agrupado entre tiendas con IDs canónicos y `aliases`; una ficha puede resolver cualquier ID de tienda.
- 22 notas olfativas en 8 familias, con `notesInferred` para separar notas reales de notas adivinadas.
- Comparador de precios por tienda, disponibilidad, historial y enlaces de salida ya medidos.
- Panel de administración con patrones de curación (`app_metadata` para temporadas, alta/edición de enlaces de Mercado Libre).
- Una guía editorial que ya presenta dupes como “comparaciones de la comunidad”, no como equivalencias oficiales.

Los hallazgos que condicionan el diseño:

- **3.574 perfumes** en el índice, **3.398 comparables** (2+ tiendas), **13 tiendas** con productos hoy y **1.486 fichas indexables** (3+ tiendas).
- **2.760 de las 3.592 fichas de `/api/products` (76,8 %)** tienen notas “curadas” (perfil base o texto de la tienda) y **832 (23,2 %)** tienen notas inferidas por nombre/marca; estas últimas no deberían usarse para calcular similitud.
- **453 perfumes (12,6 %)** mencionan literalmente “inspirado en…” en su nombre o descripción. De ellos, **157 son de marcas del segmento árabe**, que es el subconjunto con mayor precisión. El resto son, en su mayoría, textos de marketing (“inspirado en el Mediterráneo”), no dupes.
- Un emparejamiento automático conservador sobre las descripciones árabes produce **89 relaciones dupe → original**, con **60 originales distintos** y **57 originales comparables** en 2+ tiendas. Es una base realista para la primera versión.
- La fórmula de similitud probada (Jaccard ponderado por IDF + coseno de familias) acierta en pares muy cercanos (**87–90 %**), pero subestima varios dupes reales (**18–42 %**) y no separa bien un negativo (**42 %**). Con 22 notas y pirámides truncadas a 6 notas, un porcentaje global no es honesto todavía.

**Recomendación de primera versión:** fase 1 con 30–50 pares curados, sin porcentaje, con “N notas en común”, fuente (“dato de la tienda” / “verificado por FullFragance”), mejor precio interno y enlace recíproco. Esfuerzo estimado: **3–4 días de desarrollo** (o 2–3 si se siembra por script y el admin mínimo se pospone). Después, fase 2 con similitud estimada y validación.

---

## 1. Lo que ya existe en el repositorio

### 1.1 Catálogo, agrupación y fichas

El catálogo no son filas de una sola tienda: `catalogRepository` convierte cada listado scrapeado en un producto de catálogo y luego agrupa los listados equivalentes entre tiendas.

- **ID canónico:** `<fuente>-<sku>`, por ejemplo `falabella-80765826`.
- **Agrupación:** marca normalizada + firma del producto (nombre sin volumen/concentración) + género; `mergeScrapedProducts` elige un representante y guarda los IDs de las otras tiendas en `aliases`.
- **Resolución:** `getProductById` busca por `id` o por cualquier `aliases`, por lo que un enlace viejo de otra tienda sigue funcionando.
- **Ofertas:** cada producto conserva `offers` por tienda con precio, stock y URL; el detalle entrega `prices`, `history` y `storeHistory`.
- **Segmentos:** `perfumeSegments.js` clasifica marcas en `designer`, `niche` y `arabic`. El segmento árabe es la señal más útil para acotar dupes.

Esto significa que una relación de dupe **debe guardar IDs canónicos** (o resolver aliases al leer) y que el “original” puede existir en varias presentaciones (30 ml, 50 ml, 75 ml, EDP/EDT), cada una con su propio ID canónico.

### 1.2 Notas olfativas: qué dato hay realmente

Hay 22 notas (`n1`–`n22`) en 8 familias: Cítricos, Florales, Amaderados, Gourmand, Orientales, Especiados, Frescos y Afrutados.

La procedencia de las notas es importante:

1. **Perfil curado** (`base_products.notes`): solo 18 perfiles semilla en `backend/src/data/database.js` (Sauvage, Aventus, La Vie Est Belle, etc.).
2. **Notas extraídas de la descripción de la tienda** (`notesFromDescription`): si el texto nombra explícitamente al menos 2 notas, se consideran dato real. Es la fuente de la mayor parte de las 2.760 fichas “curadas”.
3. **Notas inferidas** (`inferOlfactoryNotes`): se adivinan por nombre, marca y categoría. `NOTE_PATTERNS` mezcla notas con pistas de marca (`n1` incluye `dior|sauvage`, `n5` incluye `black opium|good girl`), así que **no son una medición olfativa**. Se marcan con `notesInferred: true` y la ficha no las muestra.

Dos limitaciones concretas para dupes:

- `notesFromDescription` corta en **6 notas** (`matched.slice(0, 6)`), aunque las descripciones de las tiendas suelen traer 8–12. Se pierden notas de fondo, que son justamente las que más pesan en un dupe.
- El vocabulario de 22 notas no cubre notas frecuentes en las descripciones: pachulí, musgo de roble, haba tonka, cuero, tabaco, oud, salvia, coco, etc. Esas notas se descartan y la similitud queda artificialmente baja.

### 1.3 Precios y mejor oferta

`priceService.js` define 14 tiendas (`falabella-cl`, `ripley-cl`, `alisha-cl`, `silk-cl`, `elite-cl`, `cosmetic-cl`, `avinari-cl`, `paris-cl`, `abc-cl`, `preunic-cl`, `lodoro-cl`, `leparis-cl`, `dreams-cl`, `hites-cl`). Hoy la API reporta 13 con productos; Ripley aparece configurada pero sin catálogo activo.

La ficha ya calcula:

- mejor precio disponible (ordenando por disponibilidad y luego precio),
- ahorro frente a la alternativa más cara,
- precio por ml,
- historial por tienda,
- filas de afiliados de Mercado Libre separadas del comparador.

Para los dupes, el “mejor precio” debe salir del mismo índice de búsqueda (`minPrice`, `matchedStores`) y no de `basePrice`, que puede ser un precio mock o estar desactualizado.

### 1.4 Dupes que ya existen en el contenido

La guía `perfumes-arabes-inspirados-en-disenador` (`frontend/src/features/guides/guides.ts`, ~líneas 292–339) ya lista pares como:

- Armaf Club de Nuit Intense Man → Creed Aventus
- Lattafa Khamrah → Kilian Angels’ Share
- Afnan 9PM → Jean Paul Gaultier Ultra Male

La guía presenta estos pares como **comparaciones de la comunidad**, no como equivalencias oficiales. Es el precedente editorial correcto para la sección.

Además, `productMatcher.js` ya reconoce la frase “inspirado en…” en los nombres:

```js
const INSPIRATION_REFERENCE =
  /\(\s*(?:inspirad[oa]s?|inspiraci[oó]n|similar|alternativa|dupe)\b[^)]*\)?|\b(?:inspirad[oa]s?\s+en|inspiraci[oó]n\s*:?|similar\s+a|alternativa\s+a|dupe\s+de)\b.*$/i;
```

Esa referencia **se elimina del nombre normalizado para agrupar** (para que “Vulcan Feu (inspirado en God of Fire)” no se mezcle con “God of Fire”), pero el texto original sigue disponible en `name` y `description`. Es decir: el dato existe, pero hoy se usa para no agrupar, no para relacionar.

### 1.5 Admin, metadatos y analítica

- **Admin:** `/admin/catalogo` es una revisión de solo lectura (búsqueda, filtro por tienda, filtro de calidad, duplicados). `/admin/mercado-libre` permite crear y editar enlaces y usa `app_metadata` con el prefijo `meli_affiliate:`. `/admin/temporadas` guarda una configuración en `app_metadata` (`site_season`).
- **`app_metadata`:** tabla clave/valor (`key VARCHAR(100) PRIMARY KEY, value TEXT`). Ya se usa para temporadas, ingresos publicitarios y afiliados. Es el camino más rápido para una lista curada pequeña.
- **Analítica de salida:** `OutboundLink` + `trackOutboundClick` envían `{store, productId, page}` a `POST /api/analytics/outbound-click`; el backend valida que `page` esté en `detail|comparison|listing|card|favorites|home|recommendations` y guarda en `analytics_outbound_clicks`. Para dupes hay que agregar `dupes` a ese `Set` y al tipo del frontend si se usan enlaces externos.
- **Clics internos:** hoy no se miden. `analytics_events` solo registra `page_view`; no hay tabla de clics internos. Si se quiere medir el CTR del panel de dupes, hay que agregar un evento o una tabla (fase 2).

### 1.6 SEO e indexación

- `MIN_INDEXED_STORES = 3`: una ficha con menos de 3 tiendas responde `robots: { index: false, follow: true }`.
- `/perfumes/[id]/page.tsx` genera `Product` y `BreadcrumbList` en JSON-LD, canonical propio y redirección 301/308 de aliases al ID principal.
- El sitemap pide `/api/catalog/ids?minStores=3` y regenera cada hora.
- `docs/MAPA-DEL-SITIO.md` dice “Sólo si está en 4+ tiendas” en la tabla, pero su propio párrafo y el código usan 3. Es una inconsistencia documental: hoy hay **1.486 fichas con 3+ tiendas** y **715 con 4+**. Conviene corregir el doc a 3 o cambiar la política, pero no es parte de esta investigación.

Para dupes: **no se necesitan URLs nuevas en la primera versión**. El panel vive dentro de la ficha existente, se renderiza en el servidor y hereda la política de indexación de la ficha. Crear `/perfumes/[id]/dupes` o landings de “inspirado en” sería una fase posterior y requeriría el mismo umbral de 3 tiendas para no producir contenido delgado.

### 1.7 Cifras verificadas

Consultadas contra la API pública el 2026-12-09:

| Métrica | Valor |
|---|---:|
| Productos en el índice de búsqueda | 3.574 |
| Productos en `/api/products` | 3.592 |
| Comparables (2+ tiendas) | 3.398 |
| Fichas indexables (3+ tiendas) | 1.486 |
| Fichas con 4+ tiendas | 715 |
| Tiendas con productos hoy | 13 |
| Marcas distintas | 195 |
| Con notas (sobre `/api/products`) | 3.592 (100 %) |
| Notas curadas (perfil o descripción) | 2.760 (76,8 %) |
| Notas inferidas | 832 (23,2 %) |
| Productos que dicen “inspirado en…” | 453 (12,6 %) |
| …de marcas del segmento árabe | 157 |
| …de marcas no árabes (mayoría marketing) | 296 |
| Relaciones automáticas árabes → original en catálogo | 89 |
| Originales distintos | 60 |
| Originales comparables (2+ tiendas) | 57 |
| Pares con dupe y original indexables (3+ tiendas) | 16 |

Referencias más repetidas en las descripciones (conteo de matches automáticos):

| Original | Menciones |
|---|---:|
| Bleu de Chanel | 9 |
| Invictus (Paco Rabanne) | 7 |
| Aventus (Creed) | 7 |
| Erba Pura (Xerjoff) | 6 |
| Le Male Elixir (JPG) | 5 |
| Ultra Male (JPG) | 5 |
| 1 Million (Paco Rabanne) | 4 |
| Y EDP Intense (YSL) | 4 |
| Sauvage Elixir (Dior) | 4 |
| Sauvage (Dior) | 4 |

**Metodología:** se descargaron las 18 páginas de `/api/products?pageSize=200` (3.592 fichas) y se contrastó con las 3.574 del índice de búsqueda. Se aplicó una extracción literal de `inspirado en|inspirada en|inspiración en|inspiración de` sobre `name` + `description`. El emparejamiento con el catálogo usó tokens normalizados de marca + nombre, exigiendo ≥70 % de coincidencia de tokens del texto referenciado. Es una estimación conservadora, no una verdad ground truth: algunos originales no se venden en Chile (Kilian, Louis Vuitton, Xerjoff parcial) y no aparecen en el catálogo.

### 1.8 Brechas

- No existe tabla ni metadata de dupes.
- No hay curación de notas ni de relaciones desde el admin.
- No hay endpoint público de dupes.
- No hay medición de clics internos.
- La pirámide de notas está truncada y el vocabulario es corto.
- El índice de búsqueda incluye `notes` y `notesInferred`, pero solo como IDs (`n1`…`n22`); para mostrar nombres y familias hay que resolverlos con `/api/catalog/notes` o con un mapa compartido.

---

## 2. Fuentes de datos de dupes

### 2.1 Listados de tiendas (“inspirado en X”)

**Qué es:** el texto que la propia tienda escribe en el nombre o la descripción del producto. Ejemplos literales encontrados en el catálogo:

| Producto (dupe) | Texto de la tienda |
|---|---|
| Rayhaan Cedrus Blanc | “Inspirado en Cedar Chic de Carolina Herrera” |
| Orientica Amber Rouge | “Baccarat Rouge 540 de Maison Francis Kurkdjian” |
| Al Haramain Amber Oud Aqua Dubai | “Imagination de Louis Vuitton” |
| Paris Corner Mawj Cognac Blaze | “Angels’ Share de Kilian Paris” |
| Asdaaf Ameerat Al Arab Prive Rose | “Delina Exclusif de Parfums de Marly” |
| Jessica Twain Yaran | “inspirado en Yara de Lattafa” |
| Rasasi Hawas Black | “Inspirado en Hacivat de Nishane” |
| Khadlaj Island | “Inspirado en Le Beau de Jean Paul Gaultier” |
| Fragrance World Just Aswad | “Inspirado en Dior Sauvage Elixir” |
| Maison Alhambra Kismet Magic | “Inspirado en Angels’ Share de Kilian” |

**Ventajas:**

- Es el dato más barato: ya está en `scraped_products` y en el catálogo actual.
- Alta precisión en el segmento árabe: 157 productos de marcas árabes lo declaran; 89 se pudieron emparejar con un original del catálogo.
- No requiere scraping nuevo ni licencias externas.
- Permite mostrar la relación con la misma frase que usa la tienda, sin inventar.

**Problemas:**

- No todos los “inspirado en” son dupes. En marcas no árabes (296 casos) suele ser marketing: Acqua di Giò “inspirado en la costa salvaje del Mediterráneo”, Eros “inspirado en la mitología griega”. Hay que filtrar por segmento, por marca del referente o por revisión humana.
- La tienda puede equivocarse o simplificar (“tipo Sauvage” cuando se parece a Sauvage Elixir).
- La cobertura es desigual: Lattafa, Maison Alhambra, Armaf, Rasasi y Fragrance World concentran la mayoría; otras marcas no declaran nada.
- El original puede no venderse en Chile (Kilian, Louis Vuitton, Nasomatto, etc.), así que el enlace de compra del original no siempre existe.
- Legalmente, el texto es de la tienda; se puede usar como referencia factual, pero no copiar párrafos completos ni presentarlo como propio. La práctica actual de scraping ya existe; conviene revisar los términos de cada retailer si se amplía.

**Veredicto:** es la fuente principal para la primera versión, con revisión humana y límite al segmento árabe + referentes reconocidos.

### 2.2 Lista curada por FullFragance

**Qué es:** una lista editorial de pares, revisada por una persona, con fuente y confianza. Puede combinar:

- los 89 candidatos automáticos de las descripciones,
- los pares de la guía existente (Aventus/Club de Nuit, Angels’ Share/Khamrah, Ultra Male/9PM),
- conocimiento de la comunidad verificado manualmente.

**Ventajas:**

- Máxima precisión y control editorial.
- Permite lanzar con 30–50 pares aunque la extracción automática falle.
- Se puede etiquetar la confianza (“dato de tienda”, “verificado”, “opinión de comunidad”).
- Es la única fuente que permite un porcentaje defendible, porque se puede revisar par a par.

**Costos:**

- Trabajo manual: 2–4 horas para 30–50 pares si se parte de los candidatos automáticos.
- Se desactualiza si no hay mantenimiento.
- No escala a miles de productos sin automatización.

**Veredicto:** necesaria para el lanzamiento y para calibrar cualquier fórmula.

### 2.3 Fragrantica

**Qué es:** la base de datos de perfumes más grande, con pirámides, reseñas y “This perfume reminds me of…”.

**Estado legal/ToS (verificado el 2026-12-09):**

- Los Términos de Servicio (efectivos 2026-01-14) prohíben expresamente el acceso automatizado: scraping, crawling, harvesting, headless browsers, endpoints internos/JSON/GraphQL no autorizados, y eludir rate limits o robots.txt (sección 5.3).
- Prohíben reproducir, duplicar, copiar, vender o revender el contenido sin acuerdo (5.5).
- Prohíben usar el contenido para entrenar IA, crear datasets, embeddings o productos que compitan con Fragrantica (5.7).
- El uso comercial de contenido requiere licencia escrita; el uso por defecto es personal y no comercial (5.9).
- El copyright del contenido es de Fragrantica o sus licenciantes (9.1); el disclaimer reafirma que no se puede copiar, republicar, vender o reutilizar sin permiso.

**Conclusión:** **no se debe scrapear Fragrantica**. Ni siquiera “solo las notas” o “solo las comparaciones”. Se puede usar como lectura humana para verificar un par y luego escribir la relación con nuestras propias palabras, citando “consenso de la comunidad”; no se debe copiar la pirámide ni las reseñas. Si se quisiera un dataset estructurado, habría que pedir una licencia comercial (la propia ToS indica el contacto de licensing).

### 2.4 Parfumo

**Qué es:** comunidad y base de datos alemana, con pirámides y valoraciones.

**Estado legal/ToS:**

- Las Reglas de la Comunidad (actualizadas 2026-12-03) dicen: “Using Parfumo in an automated way is not allowed, for example with bots or AI agents”. La violación puede suspender la cuenta.
- El contenido está protegido por copyright alemán; la copia, edición y distribución fuera de los límites legales requiere permiso.
- Parfumo ha ejercido derechos de base de datos de la UE: en julio de 2026 se publicó un takedown de un dataset scrapeado con 283K reseñas y 194K fotos, invocando la Directiva 96/9/EC.

**Conclusión:** mismo criterio que Fragrantica: **nada de scraping ni de ingestión masiva**. Solo consulta humana puntual y verificación; si se necesita licencia, negociarla.

### 2.5 Reddit

**Qué es:** hilos de r/fragrance, r/fragranceclones, r/DesiFragranceAddicts, etc., con comparaciones y opiniones.

**Estado legal/ToS:**

- El Acuerdo de Usuario y los Data API Terms restringen la recolección automatizada; el acceso a datos debe hacerse por la API oficial, con aprobación (Responsible Builder Policy) y sujeta a licencia.
- El contenido es de los usuarios y Reddit tiene una licencia amplia sobre él; el uso comercial y el entrenamiento de IA requieren permiso/licencia.
- El scraping directo (incluido el truco de `.json`) está prohibido por los términos y por `robots.txt`.

**Conclusión:** no es una fuente viable para el MVP. Se puede leer un hilo y escribir manualmente “en la comunidad se compara X con Y”, sin copiar texto ni volcar datos. Para uso sistemático, licencia y API aprobada.

### 2.6 Declaraciones de marca

**Qué es:** algunas marcas publican explícitamente “inspirado en” (marcas de dupes tipo Dossier, Oil Perfumery, etc.) o lo insinúan en el nombre. Las marcas árabes grandes (Lattafa, Armaf, Maison Alhambra) normalmente **no** publican una lista oficial de equivalencias; sus equivalencias se conocen por la comunidad y por los retailers.

**Uso recomendado:** corroboración, no fuente principal. Si una marca lo declara, se puede subir la confianza; si no, no se debe inventar una equivalencia oficial.

**Legal:** usar el nombre del original de forma nominativa (“inspirado en Angels’ Share de Kilian”) es aceptable como referencia comparativa, siempre que no se usen logos, frascos ni se sugiera afiliación. Agregar un disclaimer visible.

### 2.7 Comparación de fuentes

| Fuente | Precisión | Cobertura | Costo | Riesgo legal | Uso recomendado |
|---|---|---|---|---|---|
| Descripciones de tiendas | Alta en árabes; baja en marketing | 453 productos, 89 pares auto | Bajo | Bajo/medio (ToS de retailers) | Fuente principal + revisión |
| Lista curada FullFragance | Muy alta | 30–50 pares iniciales | Medio | Bajo | Lanzamiento y calibración |
| Fragrantica | Alta | Muy alta | Alto si se licencia | Alto (prohibido scrapear) | Solo verificación humana |
| Parfumo | Alta | Alta | Alto si se licencia | Alto (prohibido automatizar) | Solo verificación humana |
| Reddit | Media (opinión) | Alta | Medio | Alto (API/licencia) | Solo lectura puntual |
| Declaración de marca | Muy alta | Muy baja | Bajo | Bajo | Corroboración |

---

## 3. Porcentaje de similitud: qué es honesto mostrar

### 3.1 Qué se puede medir con los datos actuales

Con 22 notas y 8 familias se puede medir **solapamiento de notas** y **parecido de familias**. No se puede medir:

- intensidad o concentración real de cada nota,
- posición en la pirámide (salida/corazón/fondo) en la mayoría de los productos,
- acordes (amaderado, gourmand, chipre, etc.),
- calidad de materias primas,
- parecido percibido por una persona.

Además, la pirámide está truncada a 6 notas y muchas fichas tienen notas inferidas. Cualquier porcentaje calculado sobre eso es una **estimación de similitud de notas declaradas**, no una medición del aroma.

### 3.2 Fórmulas candidatas

Notación: `A` y `B` son conjuntos de IDs de notas; `w_n` es el peso IDF de la nota `n`; `N` es el número de productos con notas curadas; `df_n` es en cuántos productos aparece la nota.

**Jaccard simple:**

```
J(A,B) = |A ∩ B| / |A ∪ B|
```

**Jaccard ponderado por IDF** (penaliza notas comunes como bergamota y premia notas distintivas como café o incienso):

```
w_n = ln((N + 1) / (df_n + 1)) + 1
J_w(A,B) = Σ_{n ∈ A∩B} w_n / Σ_{n ∈ A∪B} w_n
```

**Coseno de familias** (compara el perfil por familia, no por nota exacta):

```
a_f = número de notas de A en la familia f
C_f(A,B) = Σ_f a_f · b_f / (||a|| · ||b||)
```

**Mezcla propuesta:**

```
S(A,B) = 0.5 · J_w(A,B) + 0.5 · C_f(A,B)
% = round(100 · S)
```

Con IDF calculado sobre las 2.760 fichas curadas, los pesos observados fueron: café 6,44; piña 4,32; menta 4,00; incienso 3,90; cacao 3,87; iris 3,81; canela 3,66; acuático 3,50; pera 3,35; manzana 3,33; vetiver 3,00; pimienta 2,75; limón 2,61; lavanda 2,53; naranja 2,35; cedro/sándalo 2,26; jazmín 2,06; rosa 2,00; bergamota 1,93; vainilla 1,87; ámbar 1,83.

**Versión mejorada (fase 2):** agregar peso por etapa (fondo 1,5; corazón 1,0; salida 0,75), exigir géneros compatibles y usar la pirámide completa. La fórmula se vuelve:

```
S = 0.4 · J_w,stage + 0.4 · C_f + 0.2 · overlap_stage
```

### 3.3 Prueba con pares reales

Se probaron 10 pares con la fórmula base. Los pares marcados “tienda” tienen una frase literal “inspirado en” en la descripción; los demás son pares de la guía o de la comunidad.

| Dupe | Original | Notas compartidas | Jaccard | J_w | Cos notas | Cos familias | Mezcla | Lectura |
|---|---|---:|---:|---:|---:|---:|---:|---|
| Rasasi Hawas Black | Nishane Hacivat | 4/5 | 0,80 | 0,85 | 0,89 | 0,89 | **87 %** | Acierta (tienda) |
| Velixir Demeter | Xerjoff Torino 21 | 4/5 | 0,80 | 0,83 | 0,89 | 0,93 | **88 %** | Acierta (tienda) |
| Paris Corner La Nuit Pendora | Lancôme La Nuit Trésor 75 ml | 5/6 | 0,83 | 0,85 | 0,91 | 0,95 | **90 %** | Acierta (tienda) |
| Jessica Twain Yaran | Lattafa Yara | 4/8 | 0,50 | 0,45 | 0,67 | 0,78 | **62 %** | Subestima (tienda) |
| Rayhaan Wolf | Azzaro The Most Wanted | 3/5 | 0,60 | 0,58 | 0,75 | 0,82 | **70 %** | Razonable (tienda; notas del dupe inferidas) |
| Fragrance World Ur Way | Armani My Way Intense | 3/6 | 0,50 | 0,47 | 0,67 | 0,94 | **71 %** | Acierta (tienda) |
| Fragrance World Just Aswad | Dior Sauvage Elixir | 1/8 | 0,12 | 0,09 | 0,22 | 0,76 | **42 %** | Subestima fuerte (tienda) |
| Mush Mush Aqua Elegance | Paco Rabanne 1 Million Black | 1/8 | 0,12 | 0,09 | 0,22 | 0,46 | **27 %** | Falso negativo (tienda) |
| Lattafa Asad | Azzaro The Most Wanted Parfum | 0/9 | 0,00 | 0,00 | 0,00 | 0,37 | **18 %** | Falso negativo (comunidad) |
| Lattafa Khamrah | Xerjoff Erba Pura | 2/7 | 0,29 | 0,23 | 0,45 | 0,60 | **42 %** | Falso positivo potencial (negativo) |

**Observaciones:**

- Los pares con pirámides densas y bien extraídas funcionan muy bien (87–90 %).
- Los pares con pirámides incompletas o mal extraídas caen a 18–42 % aunque la tienda los declare dupes (Mush Mush/1 Million, Fragrance World/Sauvage Elixir, Asad/Most Wanted).
- El negativo Khamrah/Erba Pura (42 %) puntúa **más alto** que un dupe real como Mush Mush/1 Million (27 %). Un umbral global no separa dupes de no-dupes.
- La misma relación puede variar según qué listado se elija como representante: Yaran vs Yara dio 62 % con el listado de notas curadas y 78 % con otro listado de Yara que tenía notas inferidas. El merge de notas entre tiendas no es determinista para este uso, y usar notas inferidas puede inflar el resultado.

### 3.4 Lectura honesta

Con estos datos, un “% de similitud” global sería **una falsa precisión**. Los casos que funcionan son los que ya tienen una pirámide completa; los que fallan son justamente los dupes más comunes (3–4 notas, muchas veces inferidas). Mostrar “87 %” al lado de “27 %” para dos dupes reales confunde más de lo que ayuda.

Opciones honestas, de menor a mayor riesgo:

1. **Sin porcentaje (recomendado para v1):** “Inspirado en X” + “4 notas en común: piña, bergamota, cedro, jazmín” + “dato declarado por la tienda”. Es verificable y no promete una medición.
2. **Bandas cualitativas:** “Muy similar” (≥75 % y pirámide completa), “Similar” (60–74 %), “Inspiración lejana” (40–59 %). Solo mostrar la banda, no el número. Aun así, el negativo de 42 % caería en “lejana” y podría mostrarse; conviene exigir además revisión humana.
3. **Porcentaje estimado (fase 2):** “≈ 78 % de similitud estimada”, con página de metodología, tooltip y disclaimer. Solo para pares con ≥8 notas, sin `notesInferred`, y validados por admin. Redondear a múltiplos de 5; nunca mostrar 100 % salvo que sea el mismo producto.
4. **Porcentaje “de comunidad”:** no recomendado. Fragrantica/Parfumo no licencian su “reminds me of” para esto y no se puede scrapear.

**Regla de oro:** si el dato no se puede explicar en una frase (“coinciden 4 de 6 notas declaradas”), no se muestra como porcentaje.

### 3.5 Recomendación de presentación

Para la primera versión:

- Título: **“Inspirado en Angels’ Share de Kilian Paris”** o **“Alternativas inspiradas en este perfume”**.
- Subtítulo: **“4 notas en común · Dato declarado por la tienda”**.
- Chips de notas compartidas, con las familias.
- Precio: **“Desde $28.990 en 4 tiendas”**, enlace interno a la ficha del dupe.
- Disclaimer: **“Las similitudes son referencias de la comunidad y de las tiendas; no son equivalencias oficiales.”**

Para la fase 2, si se valida:

- **“≈ 85 % de similitud estimada”** con tooltip: “Calculado sobre las notas declaradas; no es una medición de laboratorio.”
- Página `/como-comparamos#dupes` con la fórmula, el vocabulario y las limitaciones.
- No mostrar el porcentaje en pares con menos de 5 notas o con notas inferidas.

---

## 4. Modelo de datos propuesto

### 4.1 Requisitos

- Una relación tiene un **dupe** (producto del catálogo) y un **original** (producto del catálogo o solo nombre/marca).
- El original puede tener varias presentaciones (30/50/75 ml, EDP/EDT); la relación debe apuntar a un **modelo**, no a un SKU, o permitir varios IDs.
- La relación debe ser **recíproca al leer**: en la ficha del dupe se muestra “inspirado en”; en la del original, “versiones inspiradas”.
- Debe tener **fuente**, **confianza**, **estado** y **fechas** para auditar.
- Debe resolverse por `id` o `aliases`.
- El mejor precio se calcula al leer, no se guarda congelado.
- La lista debe poder sembrarse y editarse sin migración si se elige la opción rápida.

### 4.2 Opción A: `app_metadata` (rápida, sin migración)

Una clave por relación, siguiendo el patrón de `affiliateRepository`:

```
dupe:<uuid> -> {
  "id": "uuid",
  "dupeProductId": "silk-rasasi...",
  "originalProductId": "silk-nishane...",   // null si no está en el catálogo
  "originalName": "Hacivat",
  "originalBrand": "Nishane",
  "relation": "inspiration",                 // inspiration | alternative | similar
  "confidence": "store",                     // store | curated | community
  "source": "descripcion-tienda",
  "sourceUrl": "https://...",
  "evidence": "Inspirado en Hacivat de Nishane",
  "similarity": null,                        // 0-100 o null
  "status": "published",                     // draft | published | hidden
  "createdAt": "...",
  "updatedAt": "..."
}
```

**Ventajas:** cero migraciones, reutiliza el respaldo local, se implementa en horas, el admin puede ser un JSON editado por script.

**Límites:** no hay consultas relacionales ni índices; para 200+ pares empieza a ser incómodo; las actualizaciones concurrentes de la misma clave se pisan (aunque una clave por relación lo evita); no hay historial.

**Cuándo usarla:** MVP con 30–50 pares, o prueba de concepto de una semana.

### 4.3 Opción B: tabla `product_dupes` (recomendada para crecer)

```sql
CREATE TABLE IF NOT EXISTS product_dupes (
  id                  TEXT PRIMARY KEY,
  dupe_product_id     TEXT NOT NULL,
  original_product_id TEXT,                 -- nullable: original no vendido en Chile
  original_model_key  TEXT NOT NULL,        -- marca + nombre sin tamaño/concentración
  original_name       TEXT NOT NULL,
  original_brand      TEXT,
  relation            TEXT NOT NULL DEFAULT 'inspiration',
  similarity          SMALLINT,             -- 0-100, nullable
  similarity_method   TEXT,                 -- 'idf_family_v1', etc.
  confidence          TEXT NOT NULL DEFAULT 'store',
  source              TEXT NOT NULL,
  source_url          TEXT,
  evidence            TEXT,
  status              TEXT NOT NULL DEFAULT 'published',
  created_by          TEXT,
  reviewed_by         TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at         TIMESTAMPTZ,
  UNIQUE (dupe_product_id, original_model_key)
);

CREATE INDEX IF NOT EXISTS idx_product_dupes_dupe
  ON product_dupes (dupe_product_id) WHERE status = 'published';
CREATE INDEX IF NOT EXISTS idx_product_dupes_original
  ON product_dupes (original_model_key) WHERE status = 'published';
```

Notas de diseño:

- `original_model_key` permite agrupar 30/50/75 ml y EDP/EDT bajo el mismo original. Se puede construir con la lógica de `identityOf` de `catalogSearch.js` (marca normalizada + tokens sin volumen/concentración), extraída a un módulo compartido.
- `original_product_id` es el ID canónico de la presentación “principal” (la más barata o la de mejor precio); las demás se resuelven por `original_model_key`.
- No se pone FK a `scraped_products` porque los IDs canónicos son derivados y el catálogo se reconstruye en cada sincronización. La validación se hace al escribir y al leer.
- `similarity` se calcula al escribir (job de curación) y se puede recalcular cuando cambian las notas; no se calcula en cada request.
- Si se quiere guardar evidencia por nota:

```sql
CREATE TABLE IF NOT EXISTS product_dupe_notes (
  dupe_id  TEXT NOT NULL REFERENCES product_dupes(id) ON DELETE CASCADE,
  note_id  TEXT NOT NULL,
  side     TEXT NOT NULL CHECK (side IN ('shared','dupe_only','original_only')),
  stage    TEXT CHECK (stage IN ('top','heart','base')),
  PRIMARY KEY (dupe_id, note_id, side)
);
```

Para el MVP, `shared_notes` como JSONB en `product_dupes` es suficiente; la tabla normalizada se justifica si se quiere explicar la similitud nota por nota.

### 4.4 Curación y endpoints

**Público:**

```
GET /api/catalog/dupes/:productId
```

Respuesta:

```json
{
  "inspires": [
    {
      "id": "dupe:...",
      "original": { "id": "silk-nishane99", "name": "Hacivat", "brand": "Nishane", "imageUrl": "..." },
      "relation": "inspiration",
      "confidence": "store",
      "similarity": null,
      "sharedNotes": [
        { "id": "n1", "name": "Bergamota", "family": "Cítricos" },
        { "id": "n5", "name": "Jazmín", "family": "Florales" }
      ],
      "bestPrice": { "minPrice": 199990, "stores": 2 }
    }
  ],
  "inspiredBy": [
    {
      "id": "dupe:...",
      "dupe": { "id": "silk-rasasi1", "name": "Hawas Black", "brand": "Rasasi", "imageUrl": "..." },
      "sharedNotes": ["n1", "n5", "n8", "n22"],
      "bestPrice": { "minPrice": 28990, "stores": 4 }
    }
  ]
}
```

- `inspires`: relaciones donde el producto actual es el dupe.
- `inspiredBy`: relaciones donde el producto actual es el original.
- Si el producto no existe en el catálogo, `404`; si no hay relaciones, `200` con arrays vacíos.
- Cache: `public, max-age=300, stale-while-revalidate=3600`; invalidar al guardar desde admin.

**Admin:**

```
GET    /api/dupes                 # lista + filtros (status, confidence, brand)
POST   /api/dupes                 # crear
PUT    /api/dupes/:id             # editar
DELETE /api/dupes/:id             # borrar (soft delete: status='hidden')
POST   /api/dupes/import         # dry-run de candidatos desde descripciones
POST   /api/dupes/recompute      # recalcular similitud
```

Todos con `requireAdmin` y `Cache-Control: private, no-store`, siguiendo `affiliateRoutes.js`.

**Curación:**

1. Script `backend/scripts/dupes-candidates.js` lee `scraped_products`/catálogo, aplica la extracción de “inspirado en”, normaliza y propone pares con score de confianza.
2. El admin ve una cola: dupe, original propuesto, evidencia, notas compartidas, precio, estado.
3. Acciones: aprobar, editar original, marcar “no es dupe”, ocultar.
4. Al aprobar, se calcula similitud (si aplica) y se publica.
5. Un job semanal revisa relaciones cuyo dupe u original desapareció del catálogo y las marca `stale`.

### 4.5 Join de mejor precio

El panel no debe consultar `price_history` por cada dupe (N+1). Debe usar el índice de búsqueda que ya tiene `minPrice` y `storeCount` por producto:

```js
// backend/src/models/dupeService.js (propuesto)
const { getSearchIndex } = require("./catalogSearch");

function bestPriceFor(productId, index) {
  const entry = index.find(({ item }) =>
    item.product.id === productId || (item.product.aliases || []).includes(productId)
  );
  if (!entry) return null;
  const min = entry.item.minPrice;
  return {
    minPrice: Number.isFinite(min) && min > 0 ? min : null,
    stores: entry.storeCount,
    available: entry.item.prices?.some(p => p.available !== false) ?? false,
  };
}
```

Reglas:

- Mostrar “desde $X” solo si `minPrice > 0` y hay al menos una oferta disponible.
- Si `storeCount < 2`, mostrar “1 tienda” y no prometer comparación.
- No usar `product.basePrice` si `priceIsMock` es verdadero.
- Enlazar al detalle interno (`/perfumes/<id>`), no directo a la tienda, para que el usuario compare; el enlace externo se reserva para el botón de la tienda dentro del detalle.
- Si el original no está en el catálogo, mostrar “No lo comparamos en Chile todavía” y, si existe, un enlace a la guía o al buscador.

### 4.6 Reglas de calidad

- **Solo publicar** si el dupe existe, tiene notas y la relación tiene fuente.
- **No calcular similitud** con `notesInferred: true`.
- **Confianza:**
  - `store`: la descripción de la tienda lo dice literalmente.
  - `curated`: una persona lo revisó (aunque la fuente original sea la tienda).
  - `community`: consenso de comunidad verificado manualmente; nunca ingestión masiva.
- **Una relación primaria por par**; si hay varias, elegir la de mayor confianza y guardar las demás como `hidden`.
- **Género:** si dupe y original tienen géneros conocidos y distintos, marcar advertencia; no bloquear automáticamente (hay unisex).
- **Nombre del original:** guardar `original_name` y `original_brand` aunque exista `original_product_id`; así el panel sigue funcionando si el original sale del catálogo.
- **Trazabilidad:** `source_url`, `evidence`, `created_by`, `reviewed_by`, `reviewed_at`.
- **Recalculación:** cuando cambian las notas de un producto, marcar sus relaciones como `stale` y recalcular en el próximo job.
- **No duplicar** la misma relación con distinto `original_model_key` por una diferencia de tamaño.

### 4.7 Migración y compatibilidad

- La tabla es aditiva e idempotente (`CREATE TABLE IF NOT EXISTS`), como `001-outbound-clicks.sql`.
- Se puede agregar a `initDatabase` en `pgDatabase.js` y crear un script `backend/scripts/migrations/002-product-dupes.sql`.
- No toca tablas existentes; no requiere backfill.
- Si se elige `app_metadata`, no hay migración; el respaldo local ya funciona.
- Plan de rollback: `DROP TABLE product_dupes` (y `product_dupe_notes`) o borrar las claves `dupe:*`. El frontend debe tolerar `404`/arrays vacíos para que un rollback no rompa fichas.

---

## 5. UI en `ProductDetail.tsx`

### 5.1 Ubicación

La ficha actual tiene este orden:

1. breadcrumb
2. hero: resumen + mejor precio + ofertas
3. `similarPanel` (solo si hay una sola tienda y hay variantes comparables)
4. `PriceHistory`
5. `details`: “Acerca de este perfume”, resumen de compra, notas olfativas

Propuesta:

- **Panel de dupes después del hero y antes de `PriceHistory`**, cuando el producto es un dupe o tiene versiones inspiradas. Es el momento de mayor intención de compra y evita que el usuario se vaya sin ver la alternativa.
- **Enlace inverso dentro de `details`**, después de las notas, para no competir con el precio: “Este perfume inspira a…”.
- Si el producto es dupe y original a la vez (poco frecuente), mostrar un solo panel con dos subsecciones: “Se inspira en” y “Versiones inspiradas”.

No uses el `similarPanel` existente para esto: ese panel es “mismo perfume en otro tamaño” y la copy debe ser distinta. Se puede reutilizar el estilo visual (`similarPanel`, `similarList`, `similarItem`) como base, pero con una clase `dupesPanel` para no mezclar semántica.

### 5.2 Componente y datos

Propuesta de componente:

```tsx
// frontend/src/features/catalog/components/DupePanel.tsx
"use client";

import Link from "next/link";
import { Icon } from "@/shared/components/Icon";
import { OutboundLink } from "@/shared/analytics/OutboundLink";
import styles from "./DupePanel.module.css";

type DupePrice = { minPrice: number | null; stores: number; available: boolean };
type SharedNote = { id: string; name: string; family: string };

type DupeRelation = {
  id: string;
  relation: "inspiration" | "alternative" | "similar";
  confidence: "store" | "curated" | "community";
  similarity: number | null;
  originalName: string;
  originalBrand?: string;
  originalId?: string;
  sharedNotes: SharedNote[];
  bestPrice: DupePrice | null;
};

export function DupePanel({
  productName,
  inspires,
  inspiredBy,
}: {
  productName: string;
  inspires: DupeRelation[];
  inspiredBy: DupeRelation[];
}) {
  if (!inspires.length && !inspiredBy.length) return null;

  return (
    <section className={styles.panel} aria-labelledby="dupes-title">
      <div className={styles.head}>
        <span className={styles.eyebrow}>ALTERNATIVAS</span>
        <h2 id="dupes-title">Dupes e inspiraciones</h2>
        <p>
          Comparaciones declaradas por las tiendas y revisadas por FullFragance.
          No son equivalencias oficiales.
        </p>
      </div>

      {inspires.length > 0 && (
        <div className={styles.group}>
          <h3>Este perfume se inspira en</h3>
          <ul className={styles.list}>
            {inspires.map(item => (
              <li key={item.id} className={styles.item}>
                <div>
                  <strong>{item.originalName}</strong>
                  {item.originalBrand && <small>{item.originalBrand}</small>}
                  <p className={styles.notes}>
                    {item.sharedNotes.map(note => (
                      <span key={note.id}>{note.name}</span>
                    ))}
                  </p>
                  <small className={styles.source}>
                    {item.confidence === "store"
                      ? "Dato declarado por la tienda"
                      : item.confidence === "curated"
                        ? "Verificado por FullFragance"
                        : "Referencia de la comunidad"}
                  </small>
                </div>
                <div className={styles.price}>
                  {item.bestPrice?.minPrice ? (
                    <>
                      <strong>Desde ${item.bestPrice.minPrice.toLocaleString("es-CL")}</strong>
                      <small>{item.bestPrice.stores} tiendas</small>
                    </>
                  ) : (
                    <small>No comparado en Chile</small>
                  )}
                  {item.originalId ? (
                    <Link href={`/perfumes/${item.originalId}`}>Ver ficha</Link>
                  ) : (
                    <span className={styles.muted}>Sin ficha</span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {inspiredBy.length > 0 && (
        <div className={styles.group}>
          <h3>Versiones inspiradas en {productName}</h3>
          <ul className={styles.list}>
            {inspiredBy.map(item => (
              <li key={item.id} className={styles.item}>
                {/* mismo patrón, con item.dupe y enlace interno */}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className={styles.disclaimer}>
        La similitud es una referencia editorial basada en notas declaradas;
        no es una medición de laboratorio ni una recomendación de compra.
      </p>
    </section>
  );
}
```

Recomendaciones de implementación:

- **Cargar los dupes en el servidor** (`perfumes/[id]/page.tsx`) y pasarlos como prop, junto con `initialResult`, para que el panel esté en el HTML inicial y Google lo vea. Si se cargan en el cliente, se pierde SEO y se agrega un waterfall.
- Agregar `dupes` a `ProductDetailResult` o un campo separado `DupeResult` en la respuesta de `/api/prices/:id`; lo segundo evita romper el contrato actual.
- Si se usa cliente, reutilizar el patrón de `loadProduct` con `useEffect` y estado, pero el servidor es preferible.
- No hacer una request por cada fila: el endpoint devuelve `sharedNotes` y `bestPrice` ya resueltos.
- Para imágenes de los originales, usar `productImageUrl` y el fallback existente; si no hay imagen, `BrandIcon`.

### 5.3 Copy

Ejemplos:

- **Dupe:** “Inspirado en **Angels’ Share** de Kilian Paris” · “4 notas en común: canela, vainilla, ámbar, sándalo” · “Dato declarado por la tienda”.
- **Original:** “**Khamrah** (Lattafa) se inspira en este perfume” · “6 notas en común” · “Verificado por FullFragance”.
- **Precio:** “Desde **$14.990** en 2 tiendas” / “Desde **$199.990** en 2 tiendas”.
- **Sin ficha del original:** “No lo comparamos en Chile todavía”.
- **Disclaimer:** “Las similitudes son referencias de la comunidad y de las tiendas; no son equivalencias oficiales. Los precios pueden cambiar.”

Evitar:

- “Clon exacto”, “dupe 1:1”, “idéntico”, “mejor que el original”.
- “% de similitud” sin metodología.
- Logos o frascos del original.
- “Copia” o “imitación” como afirmación legal.

### 5.4 Estados vacíos

- **Sin relaciones:** no renderizar el panel. No mostrar un bloque vacío que parezca un error.
- **Sin precio:** mostrar “No comparado en Chile” o “Sin stock”, no “$0”.
- **Original sin ficha:** texto + nombre, sin enlace; si hay guía relacionada, enlazarla.
- **Error de carga:** si el panel se carga en cliente, ocultarlo silenciosamente; nunca romper la ficha por un fallo de dupes.
- **Producto con una sola tienda:** el panel puede ser especialmente útil (“esta ficha no compara precios, pero mira estas alternativas que sí”); es una buena sinergia con el `similarPanel` existente.

### 5.5 Enlace inverso

- En la ficha del original, sección “Versiones inspiradas en este perfume”, con la lista de dupes y su mejor precio.
- En la ficha del dupe, sección “Este perfume se inspira en”, con el original.
- Si el original tiene varias presentaciones, enlazar a la más barata o a la de mejor precio; mostrar “desde” y el tamaño.
- El enlace debe ser recíproco y canónico: `/perfumes/<id-principal>`; si llega un alias, la página redirige.
- Si el original no está en el catálogo, no hay enlace inverso; el panel del dupe igual muestra el nombre.

### 5.6 SEO

- **Renderizar en servidor** el nombre del original, la marca, las notas compartidas y el precio “desde”. Google ve el contenido sin ejecutar JS.
- **JSON-LD:** agregar `isSimilarTo` al `Product` existente para las relaciones publicadas:

```json
{
  "@type": "Product",
  "name": "Rasasi Hawas Black EDP 100 ml",
  "isSimilarTo": [
    {
      "@type": "Product",
      "name": "Nishane Hacivat EDP 100 Ml Unisex",
      "brand": { "@type": "Brand", "name": "Nishane" }
    }
  ]
}
```

No agregar `offers` del original si no se vende en Chile; no afirmar precios que no se pueden comparar. `isSimilarTo` es una propiedad válida de Schema.org y no implica equivalencia.

- **Canonical:** no cambia; el panel vive en la misma URL.
- **Sitemap:** no cambia en v1; no hay URLs nuevas.
- **Indexación:** la ficha sigue la regla de 3+ tiendas. Un panel de dupes en una ficha `noindex, follow` no se indexa, pero los enlaces internos siguen siendo útiles.
- **Enlaces internos:** dupe ↔ original, y desde el panel al buscador por marca. Ayudan a descubrir fichas y a distribuir autoridad.
- **Contenido delgado:** no crear una página por dupe en v1. Si se crea `/inspirado-en/[slug]`, exigir 3+ tiendas y contenido editorial propio (notas, diferencias, precio) para no ser una página de afiliado vacía.
- **Título/meta:** no cambiar el título de la ficha por “y alternativas”; el título actual “<perfume>: precio en Chile” responde mejor a la intención. El panel se descubre en el cuerpo.
- **Documentación:** actualizar `docs/MAPA-DEL-SITIO.md` con una fila “Sección de dupes (sin URL propia)” y corregir la inconsistencia 3 vs 4 tiendas.

### 5.7 Analítica

- **Enlaces externos:** reutilizar `OutboundLink` con `page="dupes"`; agregar `"dupes"` al `Set` de `analyticsController` y al tipo `OutboundClick` del frontend.
- **Enlaces internos:** en v1 no se miden. Si se quiere medir, agregar un evento `dupe_click`:

```json
POST /api/analytics/dupe-click
{ "productId": "silk-rasasi1", "targetId": "silk-nishane99", "surface": "detail" }
```

Guardar en una tabla `analytics_dupe_clicks` o agregar `target_id` a `analytics_events`. Es fase 2; no bloquea el lanzamiento.

- **Métricas de éxito:**
  - CTR del panel (clics a ficha del dupe / impresiones),
  - CTR de “Ver en tienda” desde el panel (outbound),
  - porcentaje de fichas con al menos una relación,
  - tiempo de curación por par,
  - tasa de reclamos/errores reportados.

### 5.8 Accesibilidad y responsive

- `section` con `aria-labelledby`, `h2` y `h3` jerárquicos.
- Listas `ul/li`; no tablas en móvil.
- No usar solo color para la confianza: texto (“Dato de tienda”, “Verificado”).
- Chips de notas con `aria-label` completo (“Nota en común: bergamota”).
- El panel debe funcionar con teclado y con lector de pantalla; los enlaces internos son `<Link>`.
- En móvil: una columna, precio y enlace debajo del nombre; evitar truncar el nombre del original.
- Si el panel es largo (muchos dupes), limitar a 4–6 y ofrecer “Ver todas las alternativas” (fase 2) o un scroll horizontal.

---

## 6. Plan por fases

### Fase 0 — Validación y política (0,5–1 día)

- Revisar 30–50 pares de los 89 candidatos automáticos con una persona.
- Definir el diccionario: “inspirado en”, “alternativa”, “similar”; qué se muestra y qué no.
- Revisar los ToS de los retailers para el uso de descripciones (si no está ya cubierto).
- Decidir si se muestra porcentaje o solo notas en común (recomendación: no en v1).
- Definir la política de originales no vendidos en Chile.

**Entregable:** lista semilla en JSON + criterios de aceptación.

### Fase 1 — MVP editorial (3–4 días)

**Backend (1,5–2 días):**

- Tabla `product_dupes` (o `app_metadata` si se quiere evitar migración).
- Seed con 30–50 pares (script + JSON).
- `GET /api/catalog/dupes/:productId`.
- `GET/POST/PUT /api/dupes` con `requireAdmin` (admin mínimo: lista y edición; se puede posponer si se siembra por script).
- Join de mejor precio con el índice de búsqueda.
- Tests: resolución por alias, original no vendido, sin stock, sin relaciones, cache.

**Frontend (1–1,5 días):**

- `DupePanel` + estilos, en la ficha del dupe y del original.
- Carga server-side desde `perfumes/[id]/page.tsx`.
- Copy, disclaimer, estados vacíos.
- `isSimilarTo` en JSON-LD.
- `page="dupes"` en `OutboundLink` si se usa enlace externo.
- Tests de render y de accesibilidad básica.

**SEO (0,5 día):**

- Verificar HTML inicial con `curl` (nombre del original presente).
- Actualizar `MAPA-DEL-SITIO.md`.
- No crear URLs nuevas.

**Criterios de aceptación:**

- Una ficha de dupe muestra “Inspirado en X”, notas compartidas, fuente y precio desde.
- Una ficha de original muestra “Versiones inspiradas”.
- Un producto sin relaciones no muestra el panel.
- Un original no vendido en Chile se muestra sin enlace roto.
- La ficha sigue indexando/no indexando igual que antes.
- El mejor precio coincide con el que muestra la ficha del dupe.

### Fase 2 — Similitud y automatización (3–5 días)

- Extraer la pirámide completa de las descripciones (subir el límite de 6, guardar etapa).
- Ampliar el vocabulario de notas (pachulí, musgo de roble, haba tonka, cuero, tabaco, oud, salvia, coco, etc.).
- Recalcular IDF y similitud; validar con 50+ pares etiquetados.
- Mostrar bandas o “≈ X %” solo en pares con ≥8 notas y sin `notesInferred`.
- Cola de candidatos en admin + job de `stale`.
- Medición de clics internos.
- Página de metodología `/como-comparamos#dupes`.

**Criterio de calidad:** precisión@3 ≥ 80 % en el set etiquetado; ningún negativo con ≥60 %; los dupes reales no bajan de 50 %.

### Fase 3 — Escala y SEO (2–4 días)

- Landings `/inspirado-en/[slug]` solo con 3+ tiendas y contenido propio.
- Integración con guías y “ofertas”.
- Sugerencias de usuarios con moderación.
- A/B test de “notas en común” vs “% estimado”.
- Si se necesita dato estructurado externo, negociar licencia (Fragrantica/Parfumo/Reddit) o construir una base propia con revisión humana.

### Tabla de esfuerzo

| Fase | Alcance | Esfuerzo | Riesgo |
|---|---|---:|---|
| 0 | Validación + política + semilla | 0,5–1 día | Bajo |
| 1 | MVP editorial, 30–50 pares, sin % | 3–4 días | Bajo/medio |
| 1b | Admin completo (CRUD, cola, filtros) | +1–2 días | Bajo |
| 2 | Pirámide completa, similitud, automatización | 3–5 días | Medio |
| 3 | Landings, comunidad, A/B | 2–4 días | Medio/alto |

**Total MVP:** 3–4 días. **Total completo:** 8–13 días.

### Riesgos

- **Legal:** scrapear Fragrantica/Parfumo/Reddit está prohibido por sus términos; no hacerlo. Usar solo lectura humana y curación propia.
- **Marca registrada:** usar el nombre del original de forma nominativa, sin logos ni frascos, con disclaimer.
- **Calidad:** las descripciones de tiendas pueden estar mal; 296 de 453 “inspirado en” no son dupes. Filtrar y revisar.
- **SEO:** contenido delgado/duplicado si se crean landings sin valor. Mantener el panel en fichas existentes en v1.
- **Mantenimiento:** precios y catálogo cambian; marcar relaciones `stale` y revisar.
- **Confianza:** un dupe equivocado o un “%” inflado daña la credibilidad del comparador. Empezar conservador.
- **Rendimiento:** evitar N+1; batch de relaciones y precios; cachear.

### Recomendación de primera versión

**Lanzar fase 1 con 30–50 pares curados y sin porcentaje.** Mostrar:

- “Inspirado en X” (o “Versiones inspiradas en este perfume”),
- notas en común (texto verificable),
- fuente y confianza,
- mejor precio interno (“desde $X en N tiendas”),
- disclaimer,
- enlace recíproco.

Ese alcance ya responde a la intención del dueño (“dupes con mejor precio”) y se puede lanzar en menos de una semana. El porcentaje se agrega cuando la pirámide esté completa y la fórmula esté calibrada; si el dueño lo pide antes, mostrarlo como **“estimado”** solo en pares con ≥8 notas y revisión humana, nunca como un dato absoluto.

---

## 7. Anexos

### A. Metodología de las cifras

- Endpoints usados: `GET /api/catalog/stats`, `GET /api/catalog/ids?minStores=1|2|3|4`, `GET /api/catalog/search?pageSize=48&page=1..75`, `GET /api/products?pageSize=200&page=1..18`, `GET /api/prices/:id`.
- Fecha: 2026-12-09.
- Universo: 3.574 productos del índice de búsqueda; 3.592 en `/api/products` (diferencia de agrupación/filtros entre endpoints).
- Notas curadas: `notesInferred === false`; inferidas: `true`.
- “Inspirado en”: regex literal sobre `name` + `description`, sin distinguir mayúsculas; se excluyeron frases de marketing por marca/segmento y por revisión de ejemplos.
- Emparejamiento automático: tokens normalizados de marca + nombre; ≥70 % de coincidencia; se excluyó el mismo producto; se prefirió el original con más tiendas.
- Los pares de similitud se calcularon con las notas del representante actual del catálogo; por eso pueden variar si cambia el representante.

### B. Pares probados (detalle)

| Dupe | Original | Notas dupe | Notas original | Intersección |
|---|---|---|---|---|
| Rasasi Hawas Black | Nishane Hacivat | n1,n5,n8,n14,n22 | n1,n5,n8,n22 | n1,n5,n8,n22 |
| Velixir Demeter | Xerjoff Torino 21 | n2,n5,n6,n8,n19 | n2,n5,n6,n19 | n2,n5,n6,n19 |
| Paris Corner La Nuit Pendora | Lancôme La Nuit Trésor 75 ml | n1,n3,n4,n11,n15,n21 | n1,n4,n11,n15,n21 | n1,n4,n11,n15,n21 |
| Jessica Twain Yaran | Lattafa Yara | n3,n4,n5,n11,n14,n21 | n2,n3,n4,n5,n9,n14 | n3,n4,n5,n14 |
| Rayhaan Wolf | Azzaro The Most Wanted | n1,n8,n16,n14 | n8,n10,n14,n16 | n8,n14,n16 |
| Fragrance World Ur Way | Armani My Way Intense | n1,n4,n5,n8,n11 | n1,n5,n9,n11 | n1,n5,n11 |
| Fragrance World Just Aswad | Dior Sauvage Elixir | n1,n4,n8,n14 | n6,n9,n10,n14,n17 | n14 |
| Mush Mush Aqua Elegance | Paco Rabanne 1 Million Black | n1,n2,n6,n14,n18 | n3,n17,n16,n14 | n14 |
| Lattafa Asad | Azzaro The Most Wanted Parfum | n1,n4,n5,n8,n9,n17 | n10,n11,n14 | — |
| Lattafa Khamrah | Xerjoff Erba Pura | n1,n11,n14,n17 | n1,n2,n3,n5,n14 | n1,n14 |

### C. Esquema SQL de referencia

```sql
-- Migración aditiva e idempotente
CREATE TABLE IF NOT EXISTS product_dupes (
  id                  TEXT PRIMARY KEY,
  dupe_product_id     TEXT NOT NULL,
  original_product_id TEXT,
  original_model_key  TEXT NOT NULL,
  original_name       TEXT NOT NULL,
  original_brand      TEXT,
  relation            TEXT NOT NULL DEFAULT 'inspiration'
                        CHECK (relation IN ('inspiration','alternative','similar')),
  similarity          SMALLINT CHECK (similarity BETWEEN 0 AND 100),
  similarity_method   TEXT,
  confidence          TEXT NOT NULL DEFAULT 'store'
                        CHECK (confidence IN ('store','curated','community')),
  source              TEXT NOT NULL,
  source_url          TEXT,
  evidence            TEXT,
  status              TEXT NOT NULL DEFAULT 'published'
                        CHECK (status IN ('draft','published','hidden','stale')),
  created_by          TEXT,
  reviewed_by         TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at         TIMESTAMPTZ,
  UNIQUE (dupe_product_id, original_model_key)
);

CREATE INDEX IF NOT EXISTS idx_product_dupes_dupe
  ON product_dupes (dupe_product_id) WHERE status = 'published';
CREATE INDEX IF NOT EXISTS idx_product_dupes_original
  ON product_dupes (original_model_key) WHERE status = 'published';
```

### D. Fuentes legales consultadas

- **Fragrantica — Terms of Service**, efectivos 2026-01-14: `https://fragrantica.com/terms-of-service.phtml`. Secciones 5.3 (no scraping/automatización), 5.5 (no reproducir), 5.7 (no IA/datasets), 5.9 (uso comercial/licencia), 9.1 (propiedad intelectual).
- **Fragrantica — Disclaimer, Compensation and Affiliate Disclosure**, actualizado 2026-01-14: `https://fragrantica.com/disclaimer.phtml`. Copyright y prohibición de copia/republicación.
- **Parfumo — Community Rules**, actualizadas 2026-12-03: `https://parfumo.com/rules`. “Automated access … not allowed” y copyright.
- **Parfumo — About us / copyright**: `https://parfumo.com/about-us` (la página redirige y no estuvo disponible en la consulta; el contenido público sí declara la protección bajo derecho de autor alemán).
- **Parfumo — takedown de dataset scrapeado**, noticia de julio de 2026 (283K reseñas, 194K fotos; Directiva 96/9/EC). No se enlaza el aviso exacto porque el repositorio de avisos de Hugging Face no es público sin autenticación; el hecho se cita como referencia, no como fuente de datos.
- **Reddit — Data API Terms**: `https://redditinc.com/policies/data-api-terms`; **Responsible Builder Policy**: `https://support.reddithelp.com/hc/en-us/articles/42728983564564`.
- **Repositorio FullFragance:** `backend/src/models/catalogRepository.js`, `catalogSearch.js`, `productMatcher.js`, `priceService.js`, `recommendationService.js`, `backend/src/data/pgDatabase.js`, `backend/src/controllers/analyticsController.js`, `backend/src/models/affiliateRepository.js`, `frontend/src/features/catalog/components/ProductDetail.tsx`, `frontend/src/app/perfumes/[id]/page.tsx`, `frontend/src/features/guides/guides.ts`, `docs/MAPA-DEL-SITIO.md`.

### E. Preguntas abiertas para el dueño

1. ¿La sección debe llamarse “dupes”, “inspiraciones”, “alternativas” o “similares”? “Dupes” es más buscado, pero “inspiraciones” es más seguro legalmente.
2. ¿Se muestra el porcentaje en la primera versión o se espera a la fase 2? (Recomendación: no en v1).
3. ¿Cuántos pares se quieren lanzar? (Recomendación: 30–50).
4. ¿Se muestran originales que no se venden en Chile? (Recomendación: sí, como texto sin enlace).
5. ¿Se crean landings `/inspirado-en/[slug]` o solo el panel en la ficha? (Recomendación: solo panel en v1).
6. ¿Quién modera las sugerencias de usuarios y con qué SLA?
7. ¿Se acepta una página de metodología con la fórmula y las limitaciones?
8. ¿Hay algún requisito de marca/legal sobre usar nombres de perfumes de terceros? (Recomendación: nominativo + disclaimer + sin logos).

---

**Fin del documento.** No se realizaron cambios de código, migraciones, escrituras en base de datos ni commits.
