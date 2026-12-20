# Enlaces afiliados de Mercado Libre

## Implementación

Se versionan el listado original (`backend/src/data/affiliates/mercado-libre-source.txt`), la semilla JSON (`mercado-libre.json`) y el informe reproducible (`match-report.json`). Cada entrada guarda nombre, URL original, ID de producto nullable, precio manual CLP nullable, fecha del precio, categoría y estado activo.

La tabla existente `app_metadata` guarda una fila JSON por enlace bajo la clave `meli_affiliate:<id>`. Las filas guardadas reemplazan individualmente a la semilla; nuevos enlaces usan UUID. No hay migración, importación automática ni escritura de producción. El respaldo local de pgDatabase conserva los cambios de desarrollo. El despliegue sólo necesita el código y la tabla app_metadata ya existente.

Se reutilizan las firmas de productMatcher con marca, volumen, concentración, variantes, tipo e identidad exacta de tokens. Sólo un candidato único recibe ID. En sets se evita contar dos veces el volumen repetido en unit. Sets y body mists requieren coincidencia exacta también al editar. Un producto ausente no se asigna a otra presentación. Los aliases del catálogo mantienen asociaciones cuando cambia el ID principal.

Mercado Libre aparece primero en la lista de ofertas, incluso sin precio, con la misma apariencia y enlaces que las otras tiendas, sin etiqueta de afiliado. Sin precio indica `Ver precio`; con precio muestra el valor manual en CLP. El enlace mantiene la URL exacta, target=_blank y rel=sponsored noopener noreferrer. Sus precios manuales no modifican prices, minPrice, ranking, conteo de tiendas, historial ni schema de ofertas. Esta carga no cambia la interfaz.

El panel `/admin/mercado-libre` lista enlaces, permite filtrar, agregar y editar nombre/URL/categoría, buscar y cambiar el producto, quitar asociación, fijar o vaciar precio, y activar/desactivar. Las rutas GET/POST `/api/affiliates/admin` y PUT `/api/affiliates/admin/:id` exigen la autenticación y rol administrador existentes. El proxy HttpOnly conserva validación de origen y CSRF. Los cambios se reflejan en la siguiente carga: el detalle usa no-store en backend y frontend (sacrifica su caché HTTP de una hora; el catálogo conserva su caché interno).

No existe seguimiento de clics salientes en el repositorio: analytics sólo registra page views e ingresos declarados. No se introdujo un sistema paralelo de clics.

## Informe de coincidencias

Catálogo: copia de sólo lectura de la API pública `https://fullfragance-backend.onrender.com/api/products?pageSize=200&page=N`, obtenida el 2026-12-19 (Chile), con 3598 productos únicos por ID en 18 páginas. El catálogo cambia mientras se pagina; es un snapshot de revisión, no una garantía de inventario. Nunca se consultó ni scrapeó Mercado Libre, ni se escribió en la DB de producción.

**266 enlaces válidos**. El reporte recalculado da **124 asociados, 17 ambiguos y 125 sin coincidencia**, sin entradas MISSING. La semilla conserva las asociaciones revisadas de sus 139 entradas anteriores, por lo que contiene **122 enlaces con productId y 144 sin asociación**. El reporte describe los candidatos actuales y no sustituye asociaciones revisadas; puede diferir cuando cambia el catálogo o el ID principal de un producto.

### Tanda del 2026-12-19

El archivo recibido contiene **132 líneas**, aunque la solicitud indicaba 130: **130 enlaces meli.la válidos y 2 URLs sociales descartadas**. Se procesaron todas las líneas válidas: **125 altas, 3 reemplazos y 2 enlaces completados**, sin duplicar esos cinco productos. Las distintas publicaciones del resto de la tanda se conservan, incluso cuando comparten perfume (por ejemplo, Yara Tous y King of Seduction Absolute).

Matching de las **130 líneas válidas**: **52 asociados / 11 ambiguos / 67 sin coincidencia**. De las **125 altas**, **49 asociados / 10 ambiguos / 66 sin coincidencia**; los 2 enlaces completados tienen coincidencia única. Las altas ambiguas o sin coincidencia mantienen productId=null. No se infieren concentración, volumen ni composición cuando el slug no los declara; sets, recargas y productos para el cabello conservan su identidad y no se fuerzan a otra presentación.

Se reemplazaron las URLs de estas entradas manteniendo su ID persistente y asociación anterior:

- Lattafa Asad EDP 100 ml → https://meli.la/2jj2jYv (ID `2pFzFYp`, productId=null; ambiguo).
- French Avenue Liquid Brun EDP 100 ml → https://meli.la/15wHLyt (ID `28xX1Hk`, producto `alisha-6290360375694`).
- Al Haramain Amber Oud Gold Edition EDP 60 ml → https://meli.la/1xPrtUp (ID `1gus4BS`, productId=null; nombre actualizado a EDP 60 ml).

Se completaron las dos entradas que estaban MISSING:

- Armaf Club de Nuit Intense Man EDP 200 ml → https://meli.la/2bbo4G8 → `silk-armf1`.
- Halloween Man EDT 125 ml → https://meli.la/1YGguGQ → `paris-240711999`.

**Necesitan regenerarse (need to be regenerated)**: Lady Million EDP 80 ml (`lady-million-edp-80ml-para-mujer`) y Halloween X 75 ml (`perfume-halloween-x-para-hombre-75ml`). El generador devolvió URLs `mercadolibre.cl/social/...` que no apuntan al producto; se excluyeron de fuente, semilla e informe.

Para recalcular: guardar un JSON del catálogo completo en un archivo local (arreglo de productos o {products:[]}) y ejecutar `node backend/scripts/match-affiliates.js /ruta/catalogo.json`. El script no conecta con ninguna DB ni URL, actualiza match-report.json y sólo crea la semilla si aún no existe, para proteger asociaciones ya revisadas. Revisar cambios del reporte antes de modificar la semilla. Los IDs del reporte se derivan de la URL fuente; en los tres reemplazos difieren del ID persistente conservado en la semilla.

Las listas siguientes corresponden al reporte recalculado completo, no a una reasignación de la semilla.

### Asociados (124)

- Lattafa Qimmah Mujer EDP 100 ml → `silk-lttf106`
- Armaf Club de Nuit Urban Elixir EDP 105 ml → `silk-armf37`
- Rasasi Hawas Ice EDP 100 ml → `silk-rass22`
- Azzaro The Most Wanted Intense EDP 100 ml → `falabella-80600212`
- French Avenue Liquid Brun EDP 100 ml → `alisha-6290360375694`
- Ralph Lauren Polo Red EDT 200 ml → `falabella-4083978`
- Calvin Klein CK One EDT 200 ml → `falabella-70086`
- Lattafa Asad Elixir EDP 100 ml → `falabella-80765849`
- Lattafa Eclaire EDP 100 ml → `falabella-80142155`
- Lattafa Hayaati EDP 100 ml → `silk-lttf26`
- Ralph Lauren Polo 67 EDT 200 ml → `paris-780430999`
- Rasasi Hawas Fire EDP 100 ml → `alisha-614514178065`
- Antonio Banderas Mediterráneo EDT 200 ml → `falabella-2798641`
- Rasasi Hawas Tropical EDP 100 ml → `alisha-614514464441`
- Rasasi Hawas Kobra EDP 100 ml → `alisha-614514331064`
- Lattafa Mayar Natural Intense EDP 100 ml → `elite-6290360598970`
- Lancôme Idôle EDP 100 ml → `paris-369158999`
- Rasasi Hawas Chrome EDP 100 ml → `alisha-614514331095`
- Paris Corner Marshmallow Blush EDP 100 ml → `alisha-6293365212230`
- Antonio Banderas Blue Seduction Woman EDT 200 ml → `falabella-3031463`
- Grandeur Tubbees Chocolate Fudge EDP 50 ml → `silk-grdr3`
- Lattafa Najdia Intense EDP 100 ml → `silk-lttf227`
- Fragrance World Hayaati EDP 100 ml → `silk-frwd45`
- Cacharel Amor Amor EDT 100 ml → `falabella-15722504`
- Versace Eros EDT 200 ml → `falabella-4691467`
- Azzaro Pour Homme EDT 100 ml → `elite-3351500980406`
- Lattafa Fakhar Black EDP 100 ml → `silk-lttf78`
- Armaf Odyssey Candee EDP 100 ml → `silk-armf68`
- Rave Now EDP 100 ml → `silk-rave1`
- Paco Rabanne Pour Homme EDT 100 ml → `silk-para61`
- Armaf Odyssey Homme 100 ml → `elite-6294015109313`
- Khadlaj Island Extrait 100 ml → `silk-kdlj5`
- Azzaro The Most Wanted Parfum 100 ml → `falabella-50070699`
- Halloween Man EDT 125 ml → `paris-240711999`
- Lattafa Yara Elixir EDP 100 ml → `silk-lttf267`
- Carolina Herrera Very Good Girl Elixir 30 ml → `falabella-80126921`
- Armaf Club de Nuit Intense Man EDP 200 ml → `silk-armf1`
- DKNY Be Delicious Fresh Blossom EDP 100 ml → `silk-dkny11`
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
- Armaf Club de Nuit Maleka EDP 105 ml → `silk-armf146`
- Hugo Boss XX Mujer EDT 100 ml → `silk-hubo3`
- Rabanne Phantom EDT 100 ml → `alisha-3349668582297`
- Maison Alhambra Glacier Gold EDP 100 ml → `alisha-6290362344094`
- Lattafa Art of Universe EDP 100 ml → `silk-lttf243`
- Armaf Odyssey Eau de Montagne EDP 100 ml → `alisha-6295199805664`
- Bharara King EDP 200 ml → `lodoro-1bharakingedp200`
- Armaf Odyssey Mandarin Sky EDP 200 ml → `silk-armf103`
- Lattafa Khamrah EDP 100 ml → `falabella-80765826`
- Calvin Klein CK One Shock Her EDT 200 ml → `silk-cakl49`
- Lancôme La Vie Est Belle EDP 30 ml → `silk-lanco72`
- Armaf Odyssey Mega EDP 60 ml → `silk-armf87`
- Maison Alhambra Maître de Blue EDP 100 ml → `silk-mahb90`
- Givenchy Ange ou Démon Le Secret EDP 100 ml → `alisha-3274870002717`
- Maison Alhambra Philos Pura EDP 100 ml → `silk-mahb124`
- Rabanne Fame EDP Intense 30 ml → `falabella-50369058`
- Antonio Banderas Black Seduction EDT 200 ml → `silk-anba19`
- Agatha Ruiz de la Prada Look EDT 80 ml + De Beso en Beso 10 ml → `falabella-80726295`
- Ariana Grande Cloud Body Mist 236 ml → `silk-argr9`
- DKNY Be Delicious Body Mist 250 ml → `alisha-085715950505`
- Yves Saint Laurent MYSLF EDP 100 ml → `paris-667883999`
- Jean Paul Gaultier Le Beau Le Parfum Intense EDP 75 ml → `silk-jpg115`
- Antonio Banderas Diávolo EDT 100 ml → `falabella-5572169`
- Jean Paul Gaultier Scandal Homme Le Parfum EDP 150 ml → `falabella-50044705`
- Victoria's Secret Bombshell EDP 100 ml → `silk-vise261`
- Maison Alhambra Olivia Blossom EDP 80 ml → `silk-mahb102`
- Yves Saint Laurent Libre Intense EDP 30 ml → `elite-3614273069533`
- Lattafa Ameer Al Oudh Intense Oud EDP 100 ml → `silk-lttf17`
- Rayhaan Pacific Aura 100 ml → `silk-ryhn25`
- Ralph Lauren Polo Blue EDT 200 ml → `silk-rala15`
- Perry Ellis 360 Red for Men EDT 100 ml → `silk-peel7`
- Giorgio Armani Stronger With You Powerfully EDP 100 ml → `falabella-80711309`
- Adolfo Domínguez Ámbar Negro EDP 120 ml → `falabella-50237995`
- Maison Alhambra My Party EDP 100 ml → `silk-mahb10`
- Antonio Banderas King of Seduction Absolute EDT 200 ml → `falabella-4987478`
- Antonio Banderas Her Secret Temptation EDT 80 ml → `falabella-5572173`
- Jean Paul Gaultier Le Male Le Parfum EDP 200 ml → `falabella-14574259`
- Afnan Supremacy Not Only Intense EDP 100 ml → `elite-6290171070214`
- Montblanc Legend Spirit EDT 100 ml → `falabella-5035939`
- Lattafa Suqraat EDP 100 ml → `silk-lttf161`
- Rasasi Hawas Black EDP 100 ml → `silk-rass24`
- Issey Miyake L'Eau d'Issey Pour Homme EDT 125 ml → `paris-982168001`
- Rasasi Hawas La Mer Men EDP 100 ml → `alisha-614514331279`
- Ralph Lauren Polo Blue Parfum 125 ml → `silk-rala201`
- Calvin Klein CK Everyone EDT 50 ml → `alisha-3614229656138`
- Versace Bright Crystal EDT 90 ml → `falabella-1815671`
- Lancôme La Vie Est Belle L'Elixir 100 ml → `falabella-80045784`
- Lattafa Eclaire Banoffi EDP 100 ml → `alisha-6290362349112`
- Antonio Banderas Golden Secret EDT 200 ml → `falabella-4484736`
- Lattafa Mashrabya EDP 100 ml → `silk-lttf207`
- Armaf Yum Yum EDP 100 ml → `silk-armf73`
- Calvin Klein CK One EDT 100 ml → `silk-cakl33`
- Fragrance World Valentia Rome Intense EDP 100 ml → `cosmetic-cos5630`
- Clinique Happy 30 ml → `paris-954263999`
- Lattafa Maahir Honor EDP 100 ml → `silk-lttf315`
- Rasasi Hawas for Him EDP 100 ml → `silk-rass10`
- Afnan 9 AM Dive EDP 100 ml → `elite-6290171072836`
- Shakira Dance Red Midnight EDT 80 ml → `falabella-15138042`
- Jean Paul Gaultier Le Beau Narcisse EDP 75 ml → `falabella-80695606`
- Afnan 9 PM Rebel EDP 100 ml → `elite-6290171075288`
- Lancôme Idôle EDP 25 ml → `paris-735279999`
- Set Giorgio Armani Stronger With You Intensely EDP 100 ml + 15 ml → `falabella-80847783`
- Jean Paul Gaultier Le Male Elixir Parfum 125 ml → `falabella-50268629`
- Tommy Hilfiger Tommy Girl EDT 100 ml → `silk-tohi45`
- Halloween Man X EDT 125 ml → `falabella-7233088`
- Antonio Banderas King of Seduction Absolute EDT 200 ml → `falabella-4987478`
- Lattafa Khamrah Waha EDP 100 ml → `silk-lttf291`
- Lattafa Angham Second Song EDP 100 ml → `elite-6290362345671`
- Lattafa Qaed Al Fursan EDP 90 ml → `silk-lttf41`

### Ambiguos (17)

- Lattafa Asad Bourbon EDP 100 ml
  - `falabella-80765860`: Perfume Asad Bourbon EDP Hombre 100 ml · 100 ml
  - `paris-959929999`: Perfume Asad Bourbon EDP 100 ml · 100 ml
- Carolina Herrera Good Girl EDP 80 ml
  - `falabella-5157438`: Perfume Mujer Good Girl EDP 80Ml · 80Ml
  - `p9`: Good Girl · EDP 80 ml
- Lattafa Asad EDP 100 ml
  - `falabella-80060226`: Asad EDP 100 Ml · 100 Ml
  - `falabella-80765831`: Perfume ASAD 100 ml EDP Hombre · 100 ml
- Afnan 9 PM EDP 100 ml
  - `elite-6290171002338`: Afnan 9 PM Hombre EDP 100 ML (H) · 100 ML
  - `elite-6290171072607`: Afnan 9 PM Pour Femme EDP 100 ML (M) · 100 ML
- Carolina Herrera 212 NYC EDT 100 ml
  - `falabella-242114`: Perfume Mujer 212 Nyc Edt 100Ml · 100Ml
  - `silk-cahe4`: Carolina Herrera 212 Men NYC EDT 100 ml · 100 ml
- Paco Rabanne Black XS for Him EDT 100 ml
  - `falabella-1462988`: Perfume Hombre Black Xs Edt 100Ml · 100Ml
  - `silk-para32`: Paco Rabanne Black XS Hombre EDT 100 ml · 100 ml
- Antonio Banderas The Icon EDP 100 ml
  - `falabella-50205381`: Banderas The Icon Edp 100 ml Para Mujer Banderas · 100 ml
  - `silk-anba151`: Antonio Banderas The Icon For Men EDP 100 ml · 100 ml
  - `silk-anba232`: Antonio Banderas The Icon The Perfume EDP 100 ml · 100 ml
  - `lodoro-1abthiconthperfeph100`: Antonio Banderas The Icon The Perfume EDP 100 Ml Hombre · 100 Ml
- Antonio Banderas The Icon Woman EDP 100 ml
  - `falabella-50205381`: Banderas The Icon Edp 100 ml Para Mujer Banderas · 100 ml
  - `silk-anba232`: Antonio Banderas The Icon The Perfume EDP 100 ml · 100 ml
- Hugo Boss Bottled EDT 100 ml
  - `paris-234098999`: Perfume BOSS Bottled EDT Hombre 100ml · 100ml
  - `p13`: Boss Bottled · EDT 100 ml
- Dior Sauvage EDT 100 ml
  - `silk-dior56`: Dior Sauvage EDT 100 ml · 100 ml
  - `p1`: Sauvage · EDT 100 ml
- Antonio Banderas Blue Seduction EDT 200 ml
  - `falabella-3031463`: Banderas Perfume Blue Seduction Woman Edt 200ml Banderas · 200ml
  - `alisha-8411061737835`: ANTONIO BANDERAS BLUE SEDUCTION MEN EDT 200ML · 200ML
- Clinique Happy 100 ml
  - `silk-clin1`: Clinique Happy Hombre EDT 100 ml · 100 ml
  - `silk-clin2`: Happy De Clinique Mujer EDP 100 ml · 100 ml
- Lattafa Yara Tous EDP 100 ml
  - `alisha-6290360594552`: LATTAFA YARA TOUS EDP 100ML · 100ML
  - `paris-907349999`: Perfume Yara Tous EDP Mujer 100 ml · 100 ml
- Lattafa Yara Tous EDP 100 ml
  - `alisha-6290360594552`: LATTAFA YARA TOUS EDP 100ML · 100ML
  - `paris-907349999`: Perfume Yara Tous EDP Mujer 100 ml · 100 ml
- Lattafa Fakhar Mujer EDP 100 ml
  - `silk-lttf143`: Lattafa Fakhar Extrait EDP 100 ml · 100 ml
  - `silk-lttf23`: Lattafa Fakhar Women EDP 100 ml · 100 ml
- Hugo Boss Femme EDP 75 ml
  - `silk-hubo38`: Hugo Boss Femme EDP 75 ml · 75 ml
  - `paris-650678999`: Perfume Boss Femme EDP Mujer 75 ml · 75 ml
- Lattafa Yara Candy EDP 100 ml
  - `silk-lttf194`: Lattafa Yara Candy EDP 100 ml · 100 ml
  - `paris-907374999`: Perfume Yara Candy EDP Mujer 100 ml · 100 ml

### Sin coincidencia (125)

- Lattafa Asad Collection 25 ml 4 piezas
- Halloween Mujer 100 ml
- Mykonos Dreamscape EDP 100 ml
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
- Afnan 9 PM Night Out Extrait 100 ml
- Armaf Odyssey Mandarin Sky Ltd Edition EDP 100 ml
- Tommy EDT 100 ml
- Jovan Musk Mujer aerosol 59 ml
- Ralph Lauren Ralph EDT 30 ml
- Sabrina Carpenter Sweet Tooth EDP
- Dolce & Gabbana Light Blue EDT 200 ml
- Al Haramain Amber Oud Gold Edition EDP 60 ml
- Tommy Hilfiger EDT 100 ml
- Afnan 9 PM Elixir 100 ml
- Homem Coragio EDP 100 ml
- Jessica Twain Yaran Candy EDP 100 ml
- Elizabeth Arden Fifth Avenue EDP 125 ml
- Ésika Impredecible 50 ml
- Plaisance Hotphoria Power EDP
- Lancôme Idôle EDP 50 ml
- Armaf Noche Club Fuego Intenso EDP 105 ml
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
- Tradicional Pour Homme Original EDT 200 ml
- Dolce & Gabbana Light Blue Capri in Love EDP 100 ml
- Armaf Club de Nuit Intense Man EDP 150 ml
- Benetton Sisterland Pink Raspberry EDT 80 ml
- Set Natura Tododia Body Splash 60 ml
- Set Dolce & Gabbana Devotion Intense EDP 100 ml + 10 ml
- Ésika City Love 50 ml
- Kiss Sexy EDT 100 ml
- Burberry Weekend EDP 50 ml
- Set Lattafa Mayar EDP 100 ml + deo 200 ml
- Lattafa Badee Al Noble Body Mist 250 ml
- L'Bel Bleu Glacial 100 ml
- Lancôme La Vie Est Belle EDP 50 ml
- Ariana Grande Cherry Eclipse 100 ml
- Lattafa Opulent Oud EDP 100 ml
- Maison Alhambra Opera Rouge Body Mist 250 ml
- Cyzone Nitro Air 100 ml
- Lattafa Qaed Al Fursan EDP 50 ml
- Set Ralph Lauren Polo 67 Extreme EDP 125 ml + 40 ml
- Puig Quorum Silver EDT 100 ml
- Victoria's Secret Velvet Petals Body Mist 250 ml
- Antonio Puig Agua Brava EDC 50 ml
- Natura Kaiak Clásico Masculino EDT 100 ml
- Armaf Odyssey Mandarin Sky Elixir EDP
- Fragrance World Intense Man Extreme Essencia EDP 100 ml
- Lattafa Blue Sapphire EDP 100 ml
- Emporio Armani Stronger With You Intensely EDP 100 ml
- Cyzone Sweet Black 50 ml
- Afnan 9 PM Night Out Extrait 100 ml
- Maison Alhambra Savo Elixir 60 ml
- Set Dana Tabu EDC 3 x 18 ml
- Natura Kaiak Océano Femenino EDT 100 ml
- Petrizzio Caramel Hair & Body Mist
- Set Agatha Ruiz de la Prada Beso EDT 100 ml + De Beso en Beso 10 ml
- Cecilia Bolocco Cuore EDP 100 ml
- Dancing Night 90 ml
- Puig Quorum Aqua EDT 100 ml
- L'Bel Mithyka EDP 50 ml
- Mykonos Glitch Extrait 100 ml
- Natura Tododia Frambuesa y Pimienta Rosa Body Mist 200 ml
- Cyzone Sweet Black Intense
- L'Bel Miss 50 ml
- Mykonos Monaco Royale EDP 100 ml
- Lancôme La Nuit Trésor Intense EDP 100 ml
- Benetton United Dreams Live Free EDT 80 ml
- Set Adolfo Domínguez Iris Vainilla 3 piezas
- Natura Humor Meu Primeiro EDT 75 ml
- L'Bel Bleu Intense Night
- Natura Essencial Oud Masculino EDP 100 ml
- Ted Lapidus Pour Homme EDT 100 ml
- Ésika Vibranza 45 ml
- Opulent Dubai EDP 100 ml
- Ésika Magnat Select 90 ml
- Set Puig Quorum Aqua EDT 100 ml + 150 ml
- Set Benetton United Dreams Live Free EDT 50 ml + loción 75 ml
- Set Lancôme La Vie Est Belle EDP 100 ml Limited Edition
- French Avenue Liquid Brun Limited Edition EDP 150 ml
- French Avenue Vulcan Feu Extrait 100 ml
- Natura Homem Potence EDP 100 ml
- Rabanne Phantom Parfum 200 ml Recarga
- Set Agatha Ruiz de la Prada Gotas de Color EDT 100 ml + De Beso en Beso EDT 10 ml
- Natura Tododia Cereza y Avellana Body Mist 200 ml
- Puig Quorum EDT 100 ml
- Mykonos Inception EDP 100 ml
- Natura Tododia Flor de Ciruela Perfume para el Cabello 60 ml
- Set Antonio Banderas Mediterráneo EDT 100 ml + deo

### Sin enlace (0)

Las dos entradas MISSING anteriores ya tienen enlace; las dos URLs sociales inválidas de esta tanda no se importaron.

## Validación

Pruebas backend: `cd backend && npm test`. Pruebas frontend: `cd frontend && npm test`. Lint: `cd frontend && npm run lint`. Producción frontend: `cd frontend && npm run build`.

Resultado de esta carga: backend **268/268**, frontend **44/44**, build de producción de Next **correcto** y `git diff --check` correcto. El lint general sólo presenta el error preexistente permitido `react-hooks/set-state-in-effect` en `frontend/src/features/admin/components/MonitoringSection.tsx:41`, sin advertencias. Se actualizaron las pruebas de la semilla para verificar URLs únicas, asociaciones conservadas en los tres reemplazos, los dos enlaces completados y coincidencias únicas de las nuevas entradas.

Sin cambios de UI, dependencias, secretos, migraciones ni escrituras de producción.
