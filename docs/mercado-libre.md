# Enlaces afiliados de Mercado Libre

## Implementación

Se versionan el listado original (`backend/src/data/affiliates/mercado-libre-source.txt`), la semilla JSON (`mercado-libre.json`) y el informe reproducible (`match-report.json`). Cada entrada guarda nombre, URL original, ID de producto nullable, precio manual CLP nullable, fecha del precio, categoría y estado activo.

La tabla existente `app_metadata` guarda una fila JSON por enlace bajo la clave `meli_affiliate:<id>`. Las filas guardadas reemplazan individualmente a la semilla; nuevos enlaces usan UUID. No hay migración, importación automática ni escritura de producción. El respaldo local de pgDatabase conserva los cambios de desarrollo. El despliegue sólo necesita el código y la tabla app_metadata ya existente.

Se reutilizan las firmas de productMatcher con marca, volumen, concentración, variantes, tipo e identidad exacta de tokens. Sólo un candidato único recibe ID. En sets se evita contar dos veces el volumen repetido en unit. Sets y body mists requieren coincidencia exacta también al editar. Un producto ausente no se asigna a otra presentación. Los aliases del catálogo mantienen asociaciones cuando cambia el ID principal.

La ficha incluye un bloque separado de Mercado Libre bajo las ofertas, con botón `Ver en Mercado Libre`, distintivo dorado `Enlace de afiliado` del estilo de tiendas colaboradoras y aviso de comisión. Sin precio indica `Ver precio en Mercado Libre`; con precio muestra CLP, actualización manual y fecha. El enlace mantiene la URL exacta, target=_blank y rel=sponsored noopener noreferrer. No modifica prices, minPrice, ranking, conteo de tiendas, historial ni schema de ofertas.

El panel `/admin/mercado-libre` lista enlaces, permite filtrar, agregar y editar nombre/URL/categoría, buscar y cambiar el producto, quitar asociación, fijar o vaciar precio, y activar/desactivar. Las rutas GET/POST `/api/affiliates/admin` y PUT `/api/affiliates/admin/:id` exigen la autenticación y rol administrador existentes. El proxy HttpOnly conserva validación de origen y CSRF. Los cambios se reflejan en la siguiente carga: el detalle usa no-store en backend y frontend (sacrifica su caché HTTP de una hora; el catálogo conserva su caché interno).

No existe seguimiento de clics salientes en el repositorio: analytics sólo registra page views e ingresos declarados. No se introdujo un sistema paralelo de clics.

## Informe de coincidencias

Catálogo: copia de sólo lectura de la API pública de FullFragance `/api/products`, obtenida el 2026-12-10, con 3551 productos únicos. El catálogo cambia mientras se pagina; es un snapshot de revisión, no una garantía de inventario. Nunca se consultó ni scrapeó Mercado Libre.

139 enlaces válidos: **71 asociados, 7 ambiguos, 61 sin coincidencia**. Dos entradas MISSING excluidas. Todas las ambigüedades y faltantes quedan con productId=null; el administrador puede revisarlos sin forzar asociaciones.

Para recalcular: guardar un JSON del catálogo completo en un archivo local (arreglo de productos o {products:[]}) y ejecutar `node backend/scripts/match-affiliates.js /ruta/catalogo.json`. El script no conecta con ninguna DB ni URL, actualiza match-report.json y sólo crea la semilla si aún no existe, para proteger asociaciones ya revisadas. Revisar cambios del reporte antes de modificar la semilla.

### Asociados (71)

- Lattafa Qimmah Mujer EDP 100 ml → `silk-lttf106`
- Rasasi Hawas Ice EDP 100 ml → `silk-rass22`
- Azzaro The Most Wanted Intense EDP 100 ml → `falabella-80600212`
- French Avenue Liquid Brun EDP 100 ml → `alisha-6290360375694`
- Ralph Lauren Polo Red EDT 200 ml → `alisha-3605970625245`
- Calvin Klein CK One EDT 200 ml → `silk-cakl36`
- Lattafa Asad Elixir EDP 100 ml → `falabella-80765849`
- Lattafa Eclaire EDP 100 ml → `falabella-80765824`
- Lattafa Hayaati EDP 100 ml → `silk-lttf26`
- Ralph Lauren Polo 67 EDT 200 ml → `paris-780430999`
- Afnan 9 PM Night Out Extrait 100 ml → `falabella-80874222`
- Rasasi Hawas Fire EDP 100 ml → `silk-rass26`
- Antonio Banderas Mediterráneo EDT 200 ml → `falabella-2798641`
- Rasasi Hawas Tropical EDP 100 ml → `alisha-614514464441`
- Rasasi Hawas Kobra EDP 100 ml → `alisha-614514331064`
- Lattafa Mayar Natural Intense EDP 100 ml → `elite-6290360598970`
- Lancôme Idôle EDP 100 ml → `falabella-80854586`
- Rasasi Hawas Chrome EDP 100 ml → `alisha-614514331095`
- Paris Corner Marshmallow Blush EDP 100 ml → `silk-prcr64`
- Antonio Banderas Blue Seduction Woman EDT 200 ml → `silk-anba31`
- Grandeur Tubbees Chocolate Fudge EDP 50 ml → `silk-grdr3`
- Lattafa Najdia Intense EDP 100 ml → `silk-lttf227`
- Fragrance World Hayaati EDP 100 ml → `silk-frwd45`
- Cacharel Amor Amor EDT 100 ml → `falabella-15722504`
- Versace Eros EDT 200 ml → `falabella-4691467`
- Azzaro Pour Homme EDT 100 ml → `elite-3351500980406`
- Lattafa Fakhar Black EDP 100 ml → `silk-lttf78`
- Armaf Odyssey Candee EDP 100 ml → `silk-armf68`
- Paco Rabanne Pour Homme EDT 100 ml → `silk-para61`
- Armaf Odyssey Homme 100 ml → `falabella-80059607`
- Carolina Herrera 212 NYC EDT 100 ml → `falabella-242114`
- Khadlaj Island Extrait 100 ml → `silk-kdlj5`
- Azzaro The Most Wanted Parfum 100 ml → `falabella-50070699`
- Lattafa Yara Elixir EDP 100 ml → `silk-lttf267`
- Carolina Herrera Very Good Girl Elixir 30 ml → `falabella-80126921`
- DKNY Be Delicious Fresh Blossom EDP 100 ml → `silk-dkny63`
- Armaf Odyssey Mega EDP 100 ml → `silk-armf39`
- Antonio Banderas King of Seduction EDT 200 ml → `falabella-4703626`
- Antonio Banderas Diávolo EDT 200 ml → `silk-anba50`
- Sabrina Carpenter Sweet Tooth EDP 30 ml → `elite-810023672920`
- Lattafa Khamrah Qahwa EDP 100 ml → `falabella-80863587`
- Bharara King EDP 100 ml → `alisha-192139474606`
- Lattafa Give Me Gourmand Berry on Top EDP 75 ml → `silk-lttf230`
- Armaf Club de Nuit Untold EDP 105 ml → `falabella-80060240`
- Lattafa His Confession EDP 100 ml → `silk-lttf195`
- Jean Paul Gaultier Le Male Ultra Male Intense EDT 125 ml → `alisha-8435415012027`
- Calvin Klein CK Be EDT 200 ml → `alisha-88300104437`
- Armaf Odyssey Mandarin Sky 60 ml → `abc-29651337`
- Lattafa Mayar EDP 100 ml → `silk-lttf91`
- Lattafa Rave Now Women EDP 100 ml → `elite-6291107456485`
- Lattafa Yara Moi EDP 100 ml → `falabella-80060233`
- Rabanne Phantom Parfum 100 ml → `alisha-3349668614592`
- Xerjoff Erba Pura EDP 50 ml → `silk-xrjf1`
- Hugo Boss XX Mujer EDT 100 ml → `silk-hubo3`
- Rabanne Phantom EDT 100 ml → `alisha-3349668582297`
- Maison Alhambra Glacier Gold EDP 100 ml → `silk-mahb307`
- Lattafa Art of Universe EDP 100 ml → `silk-lttf243`
- Armaf Odyssey Eau de Montagne EDP 100 ml → `alisha-6295199805664`
- Bharara King EDP 200 ml → `lodoro-1bharakingedp200`
- Armaf Odyssey Mandarin Sky EDP 200 ml → `silk-armf103`
- Lattafa Khamrah EDP 100 ml → `falabella-80765826`
- Calvin Klein CK One Shock Her EDT 200 ml → `silk-cakl49`
- Armaf Odyssey Mega EDP 60 ml → `silk-armf87`
- Maison Alhambra Maître de Blue EDP 100 ml → `silk-mahb90`
- Givenchy Ange ou Démon Le Secret EDP 100 ml → `alisha-3274870002717`
- Maison Alhambra Philos Pura EDP 100 ml → `silk-mahb124`
- Rabanne Fame EDP Intense 30 ml → `falabella-50369058`
- Antonio Banderas Black Seduction EDT 200 ml → `silk-anba19`
- Agatha Ruiz de la Prada Look EDT 80 ml + De Beso en Beso 10 ml → `falabella-80726295`
- Ariana Grande Cloud Body Mist 236 ml → `silk-argr9`
- DKNY Be Delicious Body Mist 250 ml → `alisha-085715950505`

### Ambiguos (7)

- Lattafa Asad Bourbon EDP 100 ml
  - `falabella-80765860`: Perfume Asad Bourbon EDP Hombre 100 ml · 100 ml
  - `paris-959929999`: Perfume Asad Bourbon EDP 100 ml · 100 ml
- Carolina Herrera Good Girl EDP 80 ml
  - `falabella-5157438`: Perfume Mujer Good Girl EDP 80Ml · 80Ml
  - `p9`: Good Girl · EDP 80 ml
- Rave Now EDP 100 ml
  - `silk-rave1`: Rave Now EDP 100 ml · 100 ml
  - `silk-rave5`: Rave Now Woman EDP 100 ml · 100 ml
  - `lodoro-01latrnowepmun100`: Rave Now Edp 100 Ml Hombre · 100 Ml
- Lattafa Asad EDP 100 ml
  - `falabella-80060226`: Asad EDP 100 Ml · 100 Ml
  - `falabella-80765831`: Perfume ASAD 100 ml EDP Hombre · 100 ml
- Afnan 9 PM EDP 100 ml
  - `elite-6290171002338`: Afnan 9 PM Hombre EDP 100 ML (H) · 100 ML
  - `elite-6290171072607`: Afnan 9 PM Pour Femme EDP 100 ML (M) · 100 ML
- Paco Rabanne Black XS for Him EDT 100 ml
  - `falabella-1462988`: Perfume Hombre Black Xs Edt 100Ml · 100Ml
  - `silk-para32`: Paco Rabanne Black XS Hombre EDT 100 ml · 100 ml
- Antonio Banderas The Icon EDP 100 ml
  - `falabella-50044666`: Perfume Hombre The Icon Edp 100 Ml Banderas · 100 Ml
  - `falabella-50205381`: Banderas The Icon Edp 100 ml Para Mujer Banderas · 100 ml
  - `silk-anba232`: Antonio Banderas The Icon The Perfume EDP 100 ml · 100 ml

### Sin coincidencia (61)

- Lattafa Asad Collection 25 ml 4 piezas
- Halloween Mujer 100 ml
- Mykonos Dreamscape EDP 100 ml
- Armaf Club de Nuit Urban Elixir EDP 105 ml
- Victoria's Secret Bare Vanilla Shimmer Body Mist 250 ml
- Dolce & Gabbana Light Blue Woman EDT 100 ml
- Valentino Uomo Born in Roma Green Stravaganza EDT 50 ml
- Emper Stallion 53 EDP 100 ml
- Armaf Odyssey Mandarin Elixir EDP 100 ml
- Lattafa Yara EDP 50 ml
- DKNY Be Delicious Lime Mojito Body Mist 250 ml
- Terre d'Hermès Intense EDP 100 ml
- K Parfum 50 ml (05088)
- Cyzone Nitro Negra / Nitro Air
- Armaf Odyssey Mandarin Sky Ltd Edition EDP 100 ml
- Tommy EDT 100 ml
- Jovan Musk Mujer aerosol 59 ml
- Ralph Lauren Ralph EDT 30 ml
- Sabrina Carpenter Sweet Tooth EDP
- Dolce & Gabbana Light Blue EDT 200 ml
- Al Haramain Amber Oud Gold Edition
- Tommy Hilfiger EDT 100 ml
- Afnan 9 PM Elixir 100 ml
- Homem Coragio EDP 100 ml
- Jessica Twain Yaran Candy EDP 100 ml
- Elizabeth Arden Fifth Avenue EDP 125 ml
- Ésika Impredecible 50 ml
- Plaisance Hotphoria Power EDP
- Lancôme Idôle EDP 50 ml
- Armaf Noche Club Fuego Intenso EDP 105 ml
- Armaf Club de Nuit Maleka EDP 105 ml
- Lattafa Fakhar Gold Extrait 100 ml
- Mykonos Conquer EDP 100 ml
- Armaf Odyssey Homme White Edition EDP 100 ml
- Ahmed Al Maghribi Kaaf Extrait 100 ml
- Oscar de la Renta Volupté EDT 100 ml
- Dolce & Gabbana Light Blue Pour Homme EDT 100 ml
- Lattafa Jouri 100 ml
- Les de Lancôme Off Now EDT 100 ml
- Natura Kaiak Aventura Mujer 100 ml
- Lancôme La Vie Est Belle EDP 100 ml
- Ésika Magnat 90 ml
- Fragrance World Bad Lad EDP 100 ml
- Lancôme La Vie Est Belle EDP 30 ml
- Mast Rome Extradose EDP 100 ml
- Lancôme Idôle Now EDP 50 ml
- Armaf Odyssey Aqua Edition EDP 60 ml
- Cacharel Eden EDP 50 ml
- Nike Man Ultra Blue EDT 100 ml
- French Avenue Safari Breeze EDP 100 ml
- Set Blue Seduction EDT 100 ml + deo
- Set Seduction X EDP 100 ml + deo
- Set Dalia Absoluta Elixir 120 ml + 10 ml + loción
- Set Hello Kitty EDT 100 ml + espejo
- Set Lattafa Yara mini 4 x 5 ml
- Set L'Bel Bleu Glacial + Bleu Acqua
- Set Noir 100 ml + mochila Etienne
- Set Ésika Kromo Black + Kromo Fire
- Ariana Grande Thank U Next Body Mist 236 ml
- Nike Coral Crush Body Mist 200 ml
- Britney Spears Curious Fragancia Corporal

### Sin enlace (2)

- Halloween Man EDT 125 ml
- Armaf Club de Nuit Intense Man EDP 200 ml

## Validación

Pruebas backend: `cd backend && npm test`. Pruebas frontend: `cd frontend && npm test`. Producción frontend: `cd frontend && npm run build`. La cobertura nueva verifica matching conservador, categorías, rutas 401/403, altas y validación, precio y fecha, desactivación, aliases, exclusión del ranking, HTML del botón y proxy de sesión.

Resultado final: backend **231/231**, frontend **10/10**, build de producción de Next **correcto** y `git diff --check` correcto. ESLint focalizado en los archivos agregados y las rutas/clientes modificados pasa. El lint general conserva tres errores anteriores `react-hooks/set-state-in-effect` en FavoritesCatalog.tsx, ProductDetail.tsx y SessionContext.tsx, más una advertencia de dependencias en FavoritesCatalog.tsx; no se modificaron esas líneas.

Next 16.4.3 notificó una vulnerabilidad conocida de la dependencia existente y detuvo la primera ejecución del build; el segundo intento finalizó correctamente con el recordatorio. Se recomienda actualizar Next en una tarea separada. No se actualizaron dependencias fuera de alcance ni se ejecutaron migraciones o conexiones directas a la base de producción. La validación de interfaz corresponde al HTML renderizado y compilación; no se tomaron capturas de navegador.
