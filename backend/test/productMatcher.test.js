const test = require("node:test");
const assert = require("node:assert/strict");
const { inferBrandFromName, canonicalBrandNames, cleanBrand, samePerfume, isSet, volumeOf, identityTokens, productSignature } = require("../src/models/productMatcher");
const { mergeScrapedProducts } = require("../src/models/catalogRepository");

function perfume(source, overrides = {}) {
  return {
    source,
    sku: `${source}-1`,
    brand: "Dior",
    name: "Perfume Dior Homme Hombre EDT 100 ml",
    presentation: "100 ml",
    price: source === "falabella-cl" ? 129990 : 119990,
    currency: "CLP",
    available: true,
    url: `https://example.com/${source}`,
    raw: {},
    ...overrides,
  };
}

test("reconoce el mismo perfume aunque las tiendas cambien palabras comerciales", () => {
  assert.equal(samePerfume(
    perfume("falabella-cl", { name: "Dior Homme EDT 100ML" }),
    perfume("ripley-cl", { name: "PERFUME DIOR HOMME HOMBRE EDT 100 ML" })
  ), true);
});

test("no mezcla concentraciones ni tamaños diferentes", () => {
  assert.equal(samePerfume(
    perfume("falabella-cl", { name: "Dior Homme EDP 100 ml" }),
    perfume("ripley-cl", { name: "Dior Homme EDT 100 ml" })
  ), false);
  assert.equal(samePerfume(
    perfume("falabella-cl"),
    perfume("ripley-cl", { name: "Dior Homme EDT 50 ml", presentation: "50 ml" })
  ), false);
});

test("reconoce variantes habituales del nombre de una marca", () => {
  assert.equal(samePerfume(
    perfume("falabella-cl", { brand: "Armani", name: "My Way EDP 90 ml" }),
    perfume("ripley-cl", { brand: "GIORGIO ARMANI", name: "Perfume My Way mujer EDP 90 ML" })
  ), true);
});

test("infiere marcas desde títulos de Cosmetic y permite matchear registros históricos", async () => {
  assert.equal(inferBrandFromName("Perfume Sospiro Liberto EDP 100 ml Unisex"), "Sospiro");
  assert.equal(inferBrandFromName("Perfume Verbena EDT 120ml Hombre de Adolfo Dominguez"), "Adolfo Dominguez");
  assert.equal(inferBrandFromName("Si Giorgio Armani EDP 30 ml"), "Giorgio Armani");

  const products = await mergeScrapedProducts([
    perfume("cosmetic-cl", { brand: "Sin marca", name: "Perfume Sospiro Liberto EDP 100 ml Unisex" }),
    perfume("falabella-cl", { brand: "Sospiro", name: "Sospiro Liberto EDP 100 ml Unisex" }),
  ]);
  assert.equal(products.length, 1);
  assert.equal(products[0].brand, "Sospiro");
  assert.equal(products[0].matchedStores, 2);
});

test("agrupa ofertas de Falabella y Ripley y conserva ambos precios", async () => {
  const products = await mergeScrapedProducts([perfume("falabella-cl"), perfume("ripley-cl")]);
  assert.equal(products.length, 1);
  assert.equal(products[0].source, "multi-store");
  assert.equal(products[0].matchedStores, 2);
  assert.deepEqual(products[0].offers.map((offer) => offer.price), [129990, 119990]);
});

test("usa la imagen de otra tienda cuando la oferta representante no la tiene", async () => {
  const products = await mergeScrapedProducts([
    perfume("falabella-cl", { imageUrl: null }),
    perfume("ripley-cl", { imageUrl: "https://rimage.ripley.cl/producto.jpg" }),
    perfume("silk-cl", { imageUrl: "https://cdn.shopify.com/producto.jpg" }),
  ]);
  assert.equal(products.length, 1);
  assert.equal(products[0].imageUrl, "https://rimage.ripley.cl/producto.jpg");
  assert.deepEqual(products[0].imageUrls, [
    "https://rimage.ripley.cl/producto.jpg",
    "https://cdn.shopify.com/producto.jpg",
  ]);
});

// ── Fix 1: Set vs individual ──────────────────────────────────────────────

test("no mezcla un set/kit con un perfume individual", () => {
  assert.equal(samePerfume(
    perfume("falabella-cl", { brand: "AZZARO", name: "Perfume Hombre Wanted Edp 100 Ml" }),
    perfume("ripley-cl", { brand: "AZZARO", name: "SET PERFUME HOMBRE AZZARO WANTED EDP 100ML+75ML+10ML" })
  ), false);
});

test("no mezcla set Born in Roma Uomo con perfume individual", () => {
  assert.equal(samePerfume(
    perfume("falabella-cl", { brand: "VALENTINO", name: "Set Perfume Hombre Born in Roma Uomo 50ml + 10ml", presentation: "50ml" }),
    perfume("ripley-cl", { brand: "VALENTINO", name: "PERFUME VALENTINO BORN IN ROMA UOMO HOMBRE EDT 50 ML", presentation: "50 ML" })
  ), false);
});

test("permite matching entre dos sets equivalentes", () => {
  assert.equal(samePerfume(
    perfume("falabella-cl", { brand: "VALENTINO", name: "Set Perfume Hombre Born in Roma Uomo EDT 50ml + 10ml", presentation: "50ml" }),
    perfume("ripley-cl", { brand: "VALENTINO", name: "SET PERFUME HOMBRE VALENTINO BORN IN ROMA UOMO EDT 50ML+10ML", presentation: "50ML" })
  ), true);
});

// ── Fix 2: Donna vs Uomo ─────────────────────────────────────────────────

test("no mezcla variante Donna con variante Uomo", () => {
  assert.equal(samePerfume(
    perfume("falabella-cl", { brand: "VALENTINO", name: "Born in Roma Uomo EDT 50 ml" }),
    perfume("ripley-cl", { brand: "VALENTINO", name: "PERFUME VALENTINO BORN IN ROMA DONNA MUJER EDP 50 ML" })
  ), false);
});

// ── Fix 3: Modificadores adicionales ──────────────────────────────────────

test("no mezcla Extradose con versión normal", () => {
  assert.equal(samePerfume(
    perfume("falabella-cl", { brand: "VALENTINO", name: "Born in Roma Uomo EDT 50 ml" }),
    perfume("ripley-cl", { brand: "VALENTINO", name: "PERFUME HOMBRE VALENTINO BORN IN ROMA EXTRADOSE UOMO EAU DE PARFUM 50ML" })
  ), false);
});

test("no mezcla Night con versión normal", () => {
  assert.equal(samePerfume(
    perfume("falabella-cl", { brand: "AZZARO", name: "Perfume Azzaro Wanted Hombre EDP 100 ML" }),
    perfume("ripley-cl", { brand: "AZZARO", name: "PERFUME AZZARO WANTED BY NIGHT HOMBRE EDP 100 ML" })
  ), false);
});

test("no mezcla Green Stravaganza con versión base", () => {
  assert.equal(samePerfume(
    perfume("falabella-cl", { brand: "VALENTINO", name: "Born in Roma Uomo EDT 50 ml" }),
    perfume("ripley-cl", { brand: "VALENTINO", name: "PERFUME HOMBRE BORN IN ROME UOMO GREEN STRAVAGANZA VALENTINO EDT 50 ML" })
  ), false);
});

// ── Fix 4: Concentración null vs definida ─────────────────────────────────

test("umbral elevado cuando uno tiene concentración y el otro no", () => {
  // Set sin concentración explícita vs perfume con EDT → distintos tokens → no match
  assert.equal(samePerfume(
    perfume("falabella-cl", { brand: "VALENTINO", name: "Born in Roma Uomo 50 ml" }),
    perfume("ripley-cl", { brand: "VALENTINO", name: "PERFUME VALENTINO BORN IN ROMA UOMO HOMBRE EDT 50 ML" })
  ), true); // Mismo perfume, mismo uomo — solo falta la concentración
});

// ── isSet detection ───────────────────────────────────────────────────────

test("isSet detecta sets por palabra clave", () => {
  assert.equal(isSet({ name: "SET PERFUME HOMBRE AZZARO WANTED EDP 100ML" }), true);
  assert.equal(isSet({ name: "Pack Perfume Carolina Herrera Good Girl" }), true);
  assert.equal(isSet({ name: "Kit Perfume Hombre Boss Bottled" }), true);
  assert.equal(isSet({ name: "Estuche Perfume Mujer Chanel No 5" }), true);
});

test("isSet detecta sets por patrón de múltiples volúmenes", () => {
  assert.equal(isSet({ name: "Perfume Hombre Born in Roma Uomo 50ml + 10ml" }), true);
  assert.equal(isSet({ name: "AZZARO WANTED EDP 100ML+75ML+10ML" }), true);
});

test("isSet devuelve false para perfumes individuales", () => {
  assert.equal(isSet({ name: "Perfume Hombre Wanted Edp 100 Ml" }), false);
  assert.equal(isSet({ name: "PERFUME VALENTINO BORN IN ROMA UOMO HOMBRE EDT 50 ML" }), false);
  assert.equal(isSet({ name: "Perfume Hombre Wanted Edp 100 Ml", presentation: "100 ml" }), false);
});

// ── Nuevas fuentes: unidades, tipos y condiciones comerciales ─────────────

test("reconoce equivalencias entre onzas y mililitros", () => {
  assert.equal(volumeOf(perfume("alisha-cl", { name: "Dior Homme EDT 1 oz", presentation: "1 oz" })), 29.57);
  assert.equal(samePerfume(
    perfume("alisha-cl", { name: "Dior Homme EDT 1 oz", presentation: "1 oz" }),
    perfume("silk-cl", { name: "Dior Homme EDT 30 ml", presentation: "30 ml" })
  ), true);
});

test("no mezcla sets con composiciones diferentes", () => {
  assert.equal(samePerfume(
    perfume("alisha-cl", { name: "Set Dior Homme EDT 100 ml + 10 ml" }),
    perfume("silk-cl", { name: "Set Dior Homme EDT 100 ml + 5 ml" })
  ), false);
});

test("no mezcla perfume, desodorante ni tester", () => {
  assert.equal(samePerfume(
    perfume("alisha-cl", { name: "Dior Homme EDT 100 ml" }),
    perfume("silk-cl", { name: "Dior Homme Deodorant 100 ml" })
  ), false);
  assert.equal(samePerfume(
    perfume("alisha-cl", { name: "Dior Homme EDT 100 ml" }),
    perfume("silk-cl", { name: "Dior Homme EDT Tester 100 ml" })
  ), false);
});

test("normaliza aliases de nombres entre tiendas", () => {
  assert.equal(samePerfume(
    perfume("alisha-cl", { brand: "Valentino", name: "Born in Roma Uomo EDT 100 ml" }),
    perfume("silk-cl", { brand: "Valentino", name: "Born in Rome Uomo EDT 100 ml" })
  ), true);
  assert.equal(samePerfume(
    perfume("alisha-cl", { brand: "Paco Rabanne", name: "One Million EDT 100 ml" }),
    perfume("silk-cl", { brand: "Rabanne", name: "1 Million EDT 100 ml" })
  ), true);
});

// ── Merge: productos se mantienen separados ───────────────────────────────

test("mergeScrapedProducts mantiene separados set y perfume individual Wanted", async () => {
  const products = await mergeScrapedProducts([
    perfume("falabella-cl", { brand: "AZZARO", name: "Perfume Hombre Wanted Edp 100 Ml", sku: "50321933" }),
    perfume("ripley-cl", { brand: "AZZARO", name: "SET PERFUME HOMBRE AZZARO WANTED EDP 100ML+75ML+10ML", sku: "2000411508384P" }),
    perfume("ripley-cl", { brand: "AZZARO", name: "PERFUME AZZARO WANTED HOMBRE EDP 100 ML", sku: "2000398101370P" }),
  ]);
  // El set debe quedar separado del perfume individual
  const setProducts = products.filter((p) => /set/i.test(p.name));
  const individualProducts = products.filter((p) => !/set/i.test(p.name));
  assert.equal(setProducts.length, 1, "Debe haber exactamente 1 set");
  assert.equal(setProducts[0].isSet, true, "El catálogo debe marcar el set para poder filtrarlo");
  assert.ok(individualProducts.length >= 1, "Debe haber al menos 1 perfume individual");
  // El perfume individual de Falabella y Ripley deben poder matchear entre sí
  const matchedIndividual = individualProducts.find((p) => p.source === "multi-store");
  assert.ok(matchedIndividual, "Los perfumes individuales de distintas tiendas deben matchear");
});

test("mergeScrapedProducts no une dos productos de la misma tienda por una coincidencia intermedia", async () => {
  const products = await mergeScrapedProducts([
    perfume("alisha-cl", { brand: "Dior", name: "Dior Homme EDT 100 ml", sku: "alisha-1" }),
    perfume("silk-cl", { brand: "Dior", name: "Dior Homme EDT 100 ml", sku: "silk-1" }),
    perfume("alisha-cl", { brand: "Dior", name: "Dior Homme Parfum 100 ml", sku: "alisha-2" }),
  ]);
  assert.equal(products.length, 2);
  assert.equal(products.find((product) => product.source === "multi-store")?.matchedStores, 2);
});

test("los números del nombre distinguen perfumes de una misma línea", () => {
  const izquierda = perfume("silk-cl", { brand: "Zak", name: "Zak Perfumes Hub No 28 EDP 100 ml" });
  const derecha = perfume("paris-cl", { brand: "Zak", name: "Zak Perfumes Hub No 33 EDP 100 ml" });
  assert.equal(samePerfume(izquierda, derecha), false);
});

test("el mismo perfume numerado se reconoce aunque cambie el formato del nombre", () => {
  assert.equal(samePerfume(
    perfume("silk-cl", { brand: "Zak", name: "Zak Perfumes Hub No 28 EDP 100 ml" }),
    perfume("paris-cl", { brand: "Zak", name: "ZAK PERFUMES HUB N° 28 EDP 100ML" })
  ), true);
});

test("no confunde dos perfumes distintos de la misma línea Elixir", () => {
  assert.equal(samePerfume(
    perfume("silk-cl", { brand: "Paco Rabanne", name: "PACO RABANNE PHANTOM ELIXIR MEN PARFUM INTENSE 100ML" }),
    perfume("paris-cl", { brand: "Paco Rabanne", name: "PACO RABANNE ONE MILLION ELIXIR PARFUM INTENSE MEN 100ML" })
  ), false);
});

test("agrupa un 212 escrito por tiendas distintas", () => {
  assert.equal(samePerfume(
    perfume("silk-cl", { brand: "Carolina Herrera", name: "Perfume Carolina Herrera 212 EDT 30 ml", presentation: "30 ml" }),
    perfume("paris-cl", { brand: "Carolina Herrera", name: "Perfume Mujer 212 Edt 30Ml", presentation: "30 ml" })
  ), true);
});

test("no mezcla 212 con 212 VIP", () => {
  assert.equal(samePerfume(
    perfume("silk-cl", { brand: "Carolina Herrera", name: "Carolina Herrera 212 Men EDT 100 ml" }),
    perfume("paris-cl", { brand: "Carolina Herrera", name: "Carolina Herrera 212 VIP Men EDT 100 ml" })
  ), false);
});

test("un volumen sin unidad no se confunde con un número del nombre", () => {
  assert.deepEqual(
    identityTokens(perfume("silk-cl", { brand: "Dior", name: "Perfume Hombre Eau Fraiche Extreme EDP 100", presentation: "" })),
    identityTokens(perfume("paris-cl", { brand: "Dior", name: "Perfume Eau Fraiche Extreme EDP Hombre 100 ml", presentation: "100 ml" }))
  );
});

test("la clave de bloqueo nunca separa dos productos que samePerfume considera iguales", () => {
  const izquierda = perfume("silk-cl", { brand: "Dior", name: "Dior Homme EDT 100 ml" });
  const derecha = perfume("paris-cl", { brand: "Dior", name: "PERFUME DIOR HOMME HOMBRE EDT 100 ML" });
  assert.equal(samePerfume(izquierda, derecha), true);
  assert.equal(
    productSignature(izquierda).blockingKey,
    productSignature(derecha).blockingKey,
    "Si dos productos matchean, deben caer en la misma cubeta o el merge nunca los compararía"
  );
});

test("unifica las distintas escrituras de una misma marca", () => {
  const names = canonicalBrandNames(["HUGO BOSS", "Hugo Boss", "HUGOBOSS", "AGATHA RUIZ DE LA PRADA", "Agatha ruiz de la prada", "DKNY", "MAISON ALHAMBRA"]);
  assert.equal(names.get("HUGOBOSS"), "Hugo Boss");
  assert.equal(names.get("Agatha ruiz de la prada"), "Agatha Ruiz de la Prada");
  assert.equal(names.get("DKNY"), "DKNY");
  assert.equal(names.get("MAISON ALHAMBRA"), "Maison Alhambra");
});

test("agrupa marcas escritas distinto y toma el género de cualquier tienda", async () => {
  const [product, ...rest] = await mergeScrapedProducts([
    perfume("falabella-cl", { brand: "HUGO BOSS", name: "Boss Bottled EDT 100 ml" }),
    perfume("elite-cl", { brand: "Hugo Boss", name: "Boss Bottled EDT 100 ML (H)" }),
  ]);
  assert.equal(rest.length, 0);
  assert.equal(product.brand, "Hugo Boss");
  assert.equal(product.gender, "Masculino");
});

test("unifica marcas mal escritas o con entidades HTML", () => {
  const names = canonicalBrandNames(["Dolce & Gabbanna", "Dolce Gabanna", "Lataffa", "Aghata Ruiz de la Prada", "Billie Elish", "Y.S.Laurent", "Victor & Rolf", "Thierry Mugler", "Christian Dior", "Blvgari"]);
  assert.equal(names.get("Dolce & Gabbanna"), "Dolce & Gabbana");
  assert.equal(names.get("Dolce Gabanna"), "Dolce & Gabbana");
  assert.equal(names.get("Lataffa"), "Lattafa");
  assert.equal(names.get("Aghata Ruiz de la Prada"), "Agatha Ruiz de la Prada");
  assert.equal(names.get("Billie Elish"), "Billie Eilish");
  assert.equal(names.get("Y.S.Laurent"), "Yves Saint Laurent");
  assert.equal(names.get("Victor & Rolf"), "Viktor & Rolf");
  assert.equal(names.get("Thierry Mugler"), "Mugler");
  assert.equal(names.get("Christian Dior"), "Dior");
  assert.equal(names.get("Blvgari"), "Bvlgari");
  assert.equal(cleanBrand("DOLCE &amp; GABBANNA"), "DOLCE & GABBANNA");
  assert.equal(cleanBrand("BENJAMIN VICU&Ntilde;A"), "BENJAMIN VICUÑA");
});

test("descarta textos de tienda que no son marcas", async () => {
  for (const junk of ["Despacho Gratis RM", "Ultimas Unidades", "Tester", "Sin marca", "Recién Llegados Todos Los Productos", "Gen&#201;rica", "Varios"]) {
    assert.equal(cleanBrand(junk), null, junk);
  }
  const [product] = await mergeScrapedProducts([perfume("silk-cl", { brand: "Ultimas Unidades", name: "Lattafa Asad EDP 100 ml" })]);
  assert.equal(product.brand, "Lattafa");
});

test("descarta un precio absurdamente bajo frente al resto de las tiendas", async () => {
  const odyssey = (source, price) => perfume(source, { brand: "Armaf", name: "Armaf Odyssey Mandarin Sky EDP 200 ml", presentation: "200 ml", price });
  const [product] = await mergeScrapedProducts([
    odyssey("lodoro-cl", 3900),
    odyssey("silk-cl", 39990),
    odyssey("leparis-cl", 59990),
  ]);
  assert.deepEqual(product.offers.map((offer) => offer.source).sort(), ["leparis-cl", "silk-cl"]);
  assert.equal(product.matchedStores, 2);
  assert.equal(product.basePrice, 39990);

  // Con una sola tienda de referencia no hay base para decidir: se conserva.
  const [pair] = await mergeScrapedProducts([odyssey("lodoro-cl", 3900), odyssey("silk-cl", 39990)]);
  assert.equal(pair.matchedStores, 2);
});

test("no inventa descripción y marca las notas deducidas del nombre", async () => {
  const [product] = await mergeScrapedProducts([perfume("silk-cl", { brand: "Lattafa", name: "Lattafa Asad EDP 100 ml" })]);
  assert.equal(product.description, null);
  assert.equal(product.notesInferred, true);
});

test("no pliega submarcas de Armani al mostrar el nombre", () => {
  const names = canonicalBrandNames(["EMPORIO ARMANI", "Armani Exchange", "ARMANI", "DIOR", "ZARA"]);
  assert.equal(names.get("EMPORIO ARMANI"), "Emporio Armani");
  assert.equal(names.get("Armani Exchange"), "Armani Exchange");
  assert.equal(names.get("ARMANI"), "Giorgio Armani");
  assert.equal(names.get("DIOR"), "Dior");
  assert.equal(names.get("ZARA"), "Zara");
});

test("detecta género por palabras en inglés y no depende del orden de las tiendas", async () => {
  const [leMale] = await mergeScrapedProducts([perfume("paris-cl", { brand: "Jean Paul Gaultier", name: "Le Male EDT 125 ml" })]);
  assert.equal(leMale.gender, "Masculino");

  const mixed = (order) => mergeScrapedProducts(order.map((source) => perfume(source, {
    brand: "Hugo Boss",
    name: source === "elite-cl" ? "Boss Bottled EDT 100 ML (U)" : "Boss Bottled Hombre EDT 100 ml",
  })));
  const [first] = await mixed(["falabella-cl", "paris-cl", "elite-cl"]);
  const [second] = await mixed(["elite-cl", "paris-cl", "falabella-cl"]);
  assert.equal(first.gender, "Masculino");
  assert.equal(second.gender, "Masculino");
});

test("el marcador (M) sólo significa mujer en Elite", async () => {
  const [other] = await mergeScrapedProducts([perfume("paris-cl", { brand: "Armaf", name: "Armaf Club de Nuit EDT 105 ml (M)" })]);
  assert.equal(other.gender, "");
  const [elite] = await mergeScrapedProducts([perfume("elite-cl", { brand: "Armaf", name: "Armaf Club de Nuit EDT 105 ml (M)" })]);
  assert.equal(elite.gender, "Femenino");
});

test("la referencia \"inspirado en\" no forma parte del nombre del perfume", () => {
  const base = { source: "silk", brand: "French Avenue", name: "French Avenue Vulcan Feu EDP 100ml" };
  assert.equal(samePerfume(base, { source: "leparis", brand: "French Avenue", name: "French Avenue Vulcan Feu EDP 100ml (inspirado en God Of Fire)" }), true);
  assert.equal(samePerfume(base, { source: "dreams", brand: "French Avenue", name: "Vulcan Feu EDP 100ml Inspirado en God of Fire de Stephane Humbert Lucas" }), true);
  // La referencia tampoco debe aportar modificadores ("Intense") al perfume.
  assert.equal(samePerfume(
    { source: "silk", brand: "Lattafa", name: "Lattafa Asad EDP 100ml" },
    { source: "leparis", brand: "Lattafa", name: "Lattafa Asad EDP 100ml (inspirado en Sauvage Elixir Intense)" },
  ), true);
});

test("sin la referencia, perfumes distintos de la misma línea siguen separados", () => {
  assert.equal(samePerfume(
    { source: "silk", brand: "Lattafa", name: "Lattafa Asad EDP 100ml" },
    { source: "leparis", brand: "Lattafa", name: "Lattafa Asad Bourbon EDP 100ml (inspirado en Sauvage Elixir)" },
  ), false);
});

// Casos reales del catálogo que quedaban sin agrupar (auditoría dic 2026).
const pair = (a, b) => [{ source: "tienda-a", ...a }, { source: "tienda-b", ...b }];

test("las palabras de género no separan el mismo perfume", () => {
  for (const [a, b] of [
    pair({ brand: "Ted Lapidus", name: "Ted Lapidus Orissima Divine EDP 100Ml Mujer" }, { brand: "Ted Lapidus", name: "TED LAPIDUS ORISSIMA DIVINE WOMAN EDP 100ML" }),
    pair({ brand: "Perry Ellis", name: "Perry Ellis Sky EDT 100 ML (H)" }, { brand: "Perry Ellis", name: "PERRY ELLIS SKY MEN EDT 100ML" }),
    pair({ brand: "Burberry", name: "Burberry Touch EDP 100Ml Mujer" }, { brand: "Burberry", name: "Burberry Touch For Women EDP 100 ML" }),
    pair({ brand: "Rasasi", name: "RASASI HAWAS ATLANTIS EDP 100ML" }, { brand: "Rasasi", name: "Rasasi Hawas Atlantis For Him EDP 100 ml" }),
    pair({ brand: "Versace", name: "Versace Eros Pour Homme EDP 100 ml" }, { brand: "Versace", name: "Perfume Hombre Eros EDP 100Ml" }),
    pair({ brand: "Maison Alhambra", name: "MAISON ALHAMBRA AQUILO MEN EDP 100ML" }, { brand: "Maison Alhambra", name: "Maison Alhambra Aquilo Pour Homme EDP 100 ML (H)" }),
    pair({ brand: "Paco Rabanne", name: "PERFUME BLACK XS FOR HER 80 ML EDP PACO RABANNE MUJER" }, { brand: "Paco Rabanne", name: "Paco Rabanne Black XS Mujer EDP 80 ml" }),
    pair({ brand: "Dolce & Gabbana", name: "Dolce & Gabbana The One EDT 100Ml Hombre" }, { brand: "Dolce & Gabbana", name: "Dolce & Gabbana The One For Men EDT 100 ML (H)" }),
    pair({ brand: "Lattafa", name: "Lattafa Fakhar For Her Edp 100 Ml Mujer" }, { brand: "Lattafa", name: "Lattafa Fakhar Women EDP 100 ml" }),
  ]) assert.equal(samePerfume(a, b), true, `${a.name} <> ${b.name}`);
});

test("las versiones de hombre y de mujer de una línea siguen separadas", () => {
  for (const [a, b] of [
    pair({ brand: "Calvin Klein", name: "PERFUME CK ONE SHOCK FOR HER 100 ML EDT CALVIN KLEIN MUJER" }, { brand: "Calvin Klein", name: "CALVIN KLEIN CK ONE SHOCK MEN EDT 100ML" }),
    pair({ brand: "Versace", name: "Versace Eros Pour Homme EDT 100 ml" }, { brand: "Versace", name: "Perfume Mujer Eros Pour Femme EDT 100Ml" }),
    pair({ brand: "Lattafa", name: "LATTAFA FAKHAR MAN EDP 100ML" }, { brand: "Lattafa", name: "Lattafa Fakhar For Her Edp 100 Ml Mujer" }),
    pair({ brand: "Burberry", name: "Burberry Brit For Him EDT 100 ml" }, { brand: "Burberry", name: "PERFUME BRIT 100 ML EDT BURBERRY MUJER" }),
  ]) assert.equal(samePerfume(a, b), false, `${a.name} <> ${b.name}`);
});

test("un número del nombre junto al volumen no se pierde", () => {
  for (const [a, b] of [
    pair({ brand: "Carolina Herrera", name: "PERFUME 212 100 ML EDT CAROLINA HERRERA MUJER" }, { brand: "Carolina Herrera", name: "Perfume Carolina Herrera 212 Mujer EDT 100 ml" }),
    pair({ brand: "Ralph Lauren", name: "Ralph Lauren Polo 67 75ml" }, { brand: "Ralph Lauren", name: "RALPH LAUREN POLO 67 MEN EDT 75ML" }),
    pair({ brand: "Moschino", name: "Perfume Mujer Toy 2 EDP 100 Ml" }, { brand: "Moschino", name: "PERFUME TOY 2 100 ML EDP MOSCHINO MUJER" }),
  ]) assert.equal(samePerfume(a, b), true, `${a.name} <> ${b.name}`);
});

test("alias, submarcas y errores de escritura de marca se agrupan", () => {
  for (const [a, b] of [
    pair({ brand: "Donna Karan", name: "Perfume Be Delicious EDP Mujer 100 ml" }, { brand: "DKNY", name: "Perfume Mujer Be Delicious EDP 100ml" }),
    pair({ brand: "Jesus del Pozo", name: "Jesus del Pozo Halloween EDT 100 ml" }, { brand: "JDP", name: "JDP Halloween EDT 100 ML (M)" }),
    pair({ brand: "Azzaro Loris", name: "AZZARO LORIS SPORT MEN EDT 100ML" }, { brand: "Azzaro", name: "Perfume Hombre Sport EDT 100Ml" }),
    pair({ brand: "Rave", name: "Rave Now Edp 100 Ml Hombre" }, { brand: "Lattafa Rave", name: "Rave Now EDP 100 ml" }),
    pair({ brand: "Zimaya", name: "ZIMAYA NIGHT SHADOW EDP 100ML" }, { brand: "Afnan Zimaya", name: "Afnan Zimaya Night Shadow EDP 100 ml" }),
    pair({ brand: "Anfar London", name: "Anfar London Midnight Homme Intense Extrait De Parfum 100 ml" }, { brand: "Anfar", name: "ANFAR MIDNIGHT HOMME INTENSE EXTRAIT DE PARFUM 100ML" }),
    pair({ brand: "Jacques Bogart", name: "Jacques Bogart Silver Scent Edt 100 Ml Hombre" }, { brand: "Bogart", name: "Bogart Silver Scent EDT 100 ml" }),
    pair({ brand: "Puig", name: "Puig Quorum Silver EDT 100 ml" }, { brand: "Antonio Puig", name: "ANTONIO PUIG QUORUM SILVER MEN EDT 100ML" }),
    pair({ brand: "Jo Milano", name: "Jo Milano Game of Spades Emerald Parfum 90 ml" }, { brand: "Jo Milano Paris", name: "Perfume Game of Spades Emerald Parfum 90 ml de Jo Milano Paris Unisex" }),
    pair({ brand: "Initio", name: "Initio Oud For Greatness EDP 90 ml" }, { brand: "Initio Parfums Prive", name: "Initio Parfums Prive Oud For Greatness Edp 90ml Unisex" }),
    pair({ brand: "Lancôme", name: "Perfume Mujer Idôle Eau de Parfum 100ml Lancôme" }, { brand: "Lanc&ocirc;me", name: "Perfume Mujer Idole Lanc&ocirc;me / 100 Ml / Eau De Parfum" }),
    pair({ brand: "Perry Ellies", name: "Perry Ellies 360 Red EDP 100Ml Mujer" }, { brand: "Perry Ellis", name: "Perry Ellis 360 Red Mujer EDP 100 ml" }),
    pair({ brand: "Karl Lagerfeld", name: "Perfume Hombre Vienna Opera Edt 100Ml" }, { brand: "Karl Lagerfield", name: "Perfume Hombre Karl Vienna Opera Karl Lagerfield / 100 Ml / Eau De Toilette" }),
    pair({ brand: "Rihanna", name: "RIHANNA VISION WOMAN EDP 100ML" }, { brand: "Rihanah", name: "PERFUME VISION POUR FEMME 100 ML EDP RIHANAH MUJER" }),
    pair({ brand: "Giorgio Beverly Hills", name: "GIORGIO BEVERLY HILLS WINGS FOR MEN EDT 100 ml" }, { brand: "Giorgio Beberly Hills", name: "PERFUME WINGS 100 ML EDT GIORGIO BEBERLY HILLS HOMBRE" }),
    pair({ brand: "Millionaire", name: "Perfume Millionaire Hombre Red Elixir EDP 100 ML" }, { brand: "Millionare", name: "Perfume Hombre Red Elixir Millionare / 100 Ml / Eau De Parfum" }),
    pair({ brand: "Ard Al Zaafaran", name: "Ard Al Zaafaran Yara Edp 50ml Mujer" }, { brand: "Al Zaafaran", name: "Al Zaafaran Yara EDP 50 ML (M)" }),
    pair({ brand: "Paris", name: "Perfume Nitro Black EDP Hombre 100 ml" }, { brand: "Dumont", name: "Dumont Nitro Black Edp 100ml Hombre" }),
    pair({ brand: "Paris", name: "Perfume 9 PM EDP Hombre 100 ml" }, { brand: "Afnan", name: "Perfume Afnan Hombre 9 PM EDP 100ml" }),
  ]) assert.equal(samePerfume(a, b), true, `${a.brand} / ${b.brand}`);
});

test("una palabra de flanker de más separa el perfume de su versión base", () => {
  for (const [a, b] of [
    pair({ brand: "Giorgio Armani", name: "Perfume Hombre Acqua Di Giò Eau De Toilette 100ml" }, { brand: "Giorgio Armani", name: "GIORGIO ARMANI ACQUA DI GIO PROFONDO MEN EDT 100ML" }),
    pair({ brand: "Jo Milano", name: "JO MILANO GAME OF SPADES QUEEN PARFUM 100ML" }, { brand: "Jo Milano Paris", name: "Perfume Game of Spades Wildcard Parfum 100 ml de Jo Milano Paris Unisex" }),
    pair({ brand: "Armaf", name: "Armaf Connoisseur EDP 100 ML (H)" }, { brand: "Armaf", name: "Armaf Connoisseur Woman Edp 100Ml" }),
    pair({ brand: "Paco Rabanne", name: "Paco Rabanne Lady Million Lucky Woman Edp 80Ml Tester" }, { brand: "Paco Rabanne", name: "Paco Rabanne Lady Million Tester EDP 80 ml" }),
    pair({ brand: "Carolina Herrera", name: "Perfume Bad Boy Cobalt Électrique EDP 150 ml de Carolina Herrera para Hombre" }, { brand: "Carolina Herrera", name: "Perfume Carolina Herrera Bad Boy Cobalt EDP 150 ml" }),
  ]) assert.equal(samePerfume(a, b), false, `${a.name} <> ${b.name}`);
  // "Set" y "Estuche" son la misma presentación; "para Hombre" no es nombre.
  for (const [a, b] of [
    pair({ brand: "Paco Rabanne", name: "Set Perfume 1 Million EDT Hombre 100 ml + Desodorante 150 ml + EDT 10 ml" }, { brand: "Paco Rabanne", name: "Perfume Hombre Estuche 1 Million Eau de Toilette 100 ml + Desodorante 150 ml + Eau de Toilette 10 ml" }),
    pair({ brand: "Rasasi", name: "RASASI HAWAS OVERDOSE FOR HIM EDP 100ML" }, { brand: "Rasasi", name: "Perfume Hawas for Him Overdose EDP 100 ml de Rasasi para Hombre" }),
  ]) assert.equal(samePerfume(a, b), true, `${a.name} <> ${b.name}`);
});

test("conectores y notas de embalaje no separan el mismo perfume", () => {
  for (const [a, b] of [
    pair({ brand: "Antonio Banderas", name: "King Seduction EDT 100ML Hombre Antonio Banderas" }, { brand: "Antonio Banderas", name: "ANTONIO BANDERAS THE KING OF SEDUCTION MEN EDT 100ML" }),
    pair({ brand: "Ariana Grande", name: "ARIANA GRANDE ARI BY ARIANA GRANDE EDP 100ML" }, { brand: "Ariana Grande", name: "Ariana Grande Ari EDP 100 ml" }),
    pair({ brand: "Versace", name: "Versace Pour Homme EDT 100 Ml (Sin Tapa) Hombre Tester" }, { brand: "Versace", name: "Versace Pour Homme Tester EDT 100 ml" }),
    pair({ brand: "Tommy Hilfiger", name: "Perfume Mujer Tommy Girl EDT 200Ml" }, { brand: "Tommy Hilfiger", name: "Tommy Girl Edt 200 ml (SIN CELOFÁN)" }),
  ]) assert.equal(samePerfume(a, b), true, `${a.name} <> ${b.name}`);
});

for (const [label, availability, expected] of [
  ["todas agotadas", [false, false], false],
  ["stock parcial", [false, true], true],
  ["stock desconocido", [false, undefined], true],
  ["una sola agotada", [false], false],
]) {
  test(`disponibilidad del catálogo: ${label}`, async () => {
    const sources = ["falabella-cl", "ripley-cl"];
    const [product] = await mergeScrapedProducts(availability.map((available, index) => perfume(sources[index], { available })));
    assert.equal(product.available, expected);
    assert.equal(product.matchedStores, availability.length);
  });
}
