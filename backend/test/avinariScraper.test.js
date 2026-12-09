const test = require("node:test");
const assert = require("node:assert/strict");
process.env.AVINARI_MIN_DELAY_MS = "0";
process.env.AVINARI_MAX_DELAY_MS = "0";
const {
  assertAvinariUrl,
  buildAvinariUcpEndpoint,
  normalizeProduct,
  parsePrice,
  extractPresentation,
  sitemapLocations,
  getCatalogProductUrls,
  isFragrance,
  scrapeDirectCatalogPage,
  scrapeProduct,
  searchCatalog,
} = require("../src/services/avinariScraper");
const { samePerfume } = require("../src/models/productMatcher");

// Producto real devuelto por el endpoint UCP de avinari.cl (consultado para
// construir este scraper), recortado a lo que usa normalizeProduct.
const ucpProduct = {
  id: "gid://shopify/Product/10480476979381",
  title: "French Avenue Axis Edp 100ml Unisex",
  url: "https://avinari.cl/products/french-avenue-axis-edp-100ml-unisex",
  handle: "french-avenue-axis-edp-100ml-unisex",
  categories: [{ value: "gid://shopify/TaxonomyCategory/hb-3-2-8-3", taxonomy: "shopify" }],
  price_range: { min: { amount: 22590, currency: "CLP" } },
  list_price_range: { min: { amount: 29390, currency: "CLP" } },
  tags: ["French Avenue", "100ML", "EAU DE PARFUM"],
  collections: [
    { handle: "perfumes", title: "PERFUMES" },
    { handle: "para-ellas", title: "PERFUMES MUJER" },
    { handle: "para-ellos", title: "PERFUMES HOMBRE" },
    { handle: "unisex", title: "PERFUMES UNISEX" },
    { handle: "french-avenue", title: "FRENCH AVENUE" },
  ],
  description: { html: "Perfume amaderado con notas de ciruela, ámbar y vainilla." },
  media: [{ type: "image", url: "https://cdn.shopify.com/french-avenue-axis.jpg" }],
  variants: [{
    id: "gid://shopify/ProductVariant/52743444103349",
    sku: "6290360378893",
    title: "Default Title",
    price: { amount: 22590, currency: "CLP" },
    list_price: { amount: 29390, currency: "CLP" },
    availability: { available: true },
  }],
};

test("normaliza un producto de catálogo UCP de Avinari", () => {
  const product = normalizeProduct(ucpProduct);
  assert.equal(product.source, "avinari-cl");
  assert.equal(product.sku, "6290360378893");
  assert.equal(product.brand, "French Avenue");
  assert.equal(product.price, 22590);
  assert.equal(product.presentation, "100ml");
  assert.equal(product.available, true);
  assert.equal(product.imageUrl, "https://cdn.shopify.com/french-avenue-axis.jpg");
  assert.equal(product.raw.compareAtPrice, 29390);
  assert.equal(product.raw.catalogProtocol, "UCP/MCP 2026-04-08");
  assert.equal(product.raw.brandSource, "known-title");
  assert.equal(product.description, "Perfume amaderado con notas de ciruela, ámbar y vainilla.");
  assert.equal(samePerfume(product, {
    source: "abc-cl",
    brand: "French Avenue",
    name: "French Avenue Axis EDP 100ml Unisex",
    presentation: "100ml",
  }), true);
});

test("usa exclusivamente el endpoint MCP autorizado y bloquea rutas privadas", () => {
  assert.equal(buildAvinariUcpEndpoint(), "https://avinari.myshopify.com/api/ucp/mcp");
  assert.throws(() => assertAvinariUrl("https://avinari.cl/cart/123"), /robots\.txt/);
  assert.throws(() => assertAvinariUrl("https://example.com/products/perfume"), /avinari\.cl/);
});

test("extrae precios y presentaciones del modelo UCP", () => {
  assert.equal(parsePrice({ amount: 19990, currency: "CLP" }), 19990);
  assert.equal(parsePrice(null), null);
  assert.equal(extractPresentation("Perfume Lattafa Asad EDP 100 ml"), "100 ml");
});

test("marca sin stock cuando ninguna variante UCP está disponible", () => {
  const product = normalizeProduct({
    ...ucpProduct,
    variants: [{ id: "gid://shopify/ProductVariant/1", sku: "SIN-STOCK", price: { amount: 19990 }, availability: { available: false } }],
  });
  assert.equal(product.available, false);
  assert.equal(product.price, 19990);
});

test("usa la colección de marca cuando el título no trae una marca conocida", () => {
  // "Pamela Díaz" es una marca local de celebridad: no está en la lista
  // curada, así que debe resolverse por colección, no por título.
  const product = normalizeProduct({
    ...ucpProduct,
    title: "Pamela Diaz Salvaje Edp 100ml Mujer",
    collections: [
      { handle: "perfumes", title: "PERFUMES" },
      { handle: "para-ellas", title: "PERFUMES MUJER" },
      { handle: "verano-2026", title: "PERFUMES VERANO 2026" },
      { handle: "pamela-diaz", title: "PAMELA DÍAZ" },
      { handle: "celebridades", title: "PERFUMES DE CELEBRIDADES" },
    ],
  });
  assert.equal(product.brand, "Pamela Díaz");
  assert.equal(product.raw.brandSource, "collection");
});

test("ignora colecciones de categoría genéricas como edición, temporada o segmento de precio", () => {
  const product = normalizeProduct({
    ...ucpProduct,
    title: "Marca Local Desert Rose Edp 100ml Mujer",
    collections: [
      { handle: "perfumes", title: "PERFUMES" },
      { handle: "para-ellas", title: "PERFUMES MUJER" },
      { handle: "verano-2026", title: "PERFUMES VERANO 2026" },
      { handle: "disenador", title: "PERFUMES DISEÑADOR" },
      { handle: "marca-local", title: "MARCA LOCAL" },
      { handle: "arabes", title: "PERFUMES ARABES" },
    ],
  });
  assert.equal(product.brand, "Marca Local");
});

test("prioriza una marca conocida por sobre una colección promocional sin marca propia", () => {
  // Bug real encontrado en Avinari: algunas fichas no tienen colección de la
  // marca y quedan solo en una colección de oferta ("5% excepto nicho y Hawas
  // Chrome"), que brandFromCollections no reconoce como genérica porque no
  // calza con ningún patrón conocido. Si la marca ya es conocida por el
  // título, debe ganarle a esa colección antes de intentar usarla.
  const product = normalizeProduct({
    ...ucpProduct,
    title: "Clinique Happy Edp 30ml Mujer",
    collections: [
      { handle: "perfumes", title: "PERFUMES" },
      { handle: "para-ellas", title: "PERFUMES MUJER" },
      { handle: "perfumes-verano-2026", title: "PERFUMES VERANO 2026" },
      { handle: "perfumes-comerciales", title: "PERFUMES COMERCIALES" },
      { handle: "perfumes-5-excepto-nicho-y-hawas-chrome", title: "5% EXCEPTO NICHO Y HAWAS CHROME" },
    ],
  });
  assert.equal(product.brand, "Clinique");
  assert.equal(product.raw.brandSource, "known-title");
});

test("reconoce marcas conocidas por el título cuando no hay colección de marca", () => {
  const product = normalizeProduct({
    ...ucpProduct,
    title: "Lattafa Asad Bourbon Edp 100ml Hombre",
    collections: [
      { handle: "perfumes", title: "PERFUMES" },
      { handle: "para-ellos", title: "PERFUMES HOMBRE" },
    ],
  });
  assert.equal(product.brand, "Lattafa");
  assert.equal(product.raw.brandSource, "known-title");
});

function mcpResponse(products) {
  return new Response(JSON.stringify({ result: { structuredContent: { products } } }));
}

test("descubre todos los sitemaps de productos, excluye imágenes y elimina duplicados", async (t) => {
  const requests = [];
  t.mock.method(global, "fetch", async (url) => {
    requests.push(url);
    if (url.endsWith("/sitemap.xml")) return new Response(`<sitemapindex>
      <sitemap><loc>https://avinari.cl/sitemap_products_1.xml?from=1&amp;to=2</loc></sitemap>
      <sitemap><loc>https://avinari.cl/sitemap_products_2.xml</loc></sitemap>
      <sitemap><loc>https://avinari.cl/sitemap_collections_1.xml</loc></sitemap>
    </sitemapindex>`);
    return new Response(`<urlset><url><loc>https://avinari.cl/</loc></url>
      <url><loc>${ucpProduct.url}</loc><image:loc>https://cdn.shopify.com/image.jpg</image:loc></url>
      <url><loc>${ucpProduct.url}/</loc></url></urlset>`);
  });
  assert.deepEqual(await getCatalogProductUrls(), [ucpProduct.url]);
  assert.deepEqual(requests, ["https://avinari.cl/sitemap.xml", "https://avinari.cl/sitemap_products_1.xml?from=1&to=2", "https://avinari.cl/sitemap_products_2.xml"]);
  assert.throws(() => sitemapLocations("local_rate_limited"), /XML válido/);
});

test("conserva exclusivamente la categoría oficial Shopify aunque el título diga perfume", async (t) => {
  assert.equal(isFragrance(ucpProduct), true);
  for (const suffix of ["", "-4", "-7"]) {
    assert.equal(isFragrance({ categories: [{ taxonomy: "shopify", value: `gid://shopify/TaxonomyCategory/hb-3-2-8${suffix}` }] }), true);
  }
  assert.equal(isFragrance({ categories: [{ taxonomy: "shopify", value: "gid://shopify/TaxonomyCategory/hb-3-2-80" }] }), false);
  assert.equal(isFragrance({ ...ucpProduct, categories: [] }), false);
  assert.equal(isFragrance({ categories: [{ taxonomy: "otra", value: ucpProduct.categories[0].value }] }), false);
  t.mock.method(global, "fetch", async () => mcpResponse([{ ...ucpProduct, title: "Perfume", categories: [] }]));
  await assert.rejects(scrapeProduct(ucpProduct.url), /categoría Shopify Fragancias/);
});

test("recorre 767 URLs en 32 lotes reanudables y filtra por categoría", async (t) => {
  const urls = Array.from({ length: 767 }, (_, index) => `https://avinari.cl/products/perfume-${index}`);
  const calls = [];
  let failOnce = true;
  t.mock.method(global, "fetch", async (url, options) => {
    const request = JSON.parse(options.body);
    assert.equal(request.params.name, "search_catalog");
    const catalog = request.params.arguments.catalog;
    assert.equal(catalog.filters.available, false);
    assert.match(catalog.query, /^handle:/);
    const handle = catalog.query.slice("handle:".length);
    const index = Number(handle.replace("perfume-", ""));
    calls.push(index);
    if (index === 26 && failOnce) {
      failOnce = false;
      throw new Error("conexión interrumpida");
    }
    return mcpResponse([{
      ...ucpProduct,
      id: `gid://shopify/Product/${index}`,
      url: urls[index],
      handle,
      categories: index < 740 ? ucpProduct.categories : [],
    }]);
  });
  const batches = [await scrapeDirectCatalogPage(1, { urls })];
  assert.equal(batches[0].totalPages, 32);
  assert.equal(batches[0].directTotal, 767);
  await assert.rejects(scrapeDirectCatalogPage(2, { urls }), /interrumpida/);
  for (let page = 2; page <= 32; page += 1) batches.push(await scrapeDirectCatalogPage(page, { urls }));
  assert.equal(calls.filter((index) => index === 24).length, 1);
  assert.equal(calls.filter((index) => index === 26).length, 2);
  assert.equal(batches.reduce((sum, batch) => sum + batch.scanned, 0), 767);
  assert.equal(batches.reduce((sum, batch) => sum + batch.products.length, 0), 740);
  assert.equal(batches.reduce((sum, batch) => sum + batch.discarded, 0), 27);
  assert.equal(batches[31].scanned, 23);
  // Un proceso nuevo puede comenzar en el lote guardado sin cursores UCP.
  const restored = await scrapeDirectCatalogPage(32, { urls: [...urls] });
  assert.equal(restored.scanned, 23);
  await assert.rejects(scrapeDirectCatalogPage(33, { urls }), /fuera del sitemap/);
});

test("no confunde un resultado parecido con la URL exacta ni oculta errores UCP", async (t) => {
  t.mock.method(global, "fetch", async () => mcpResponse([{ ...ucpProduct, handle: "otro", url: "https://avinari.cl/products/otro" }]));
  await assert.rejects(scrapeProduct(ucpProduct.url), /no encontró/);
  global.fetch = async () => new Response(JSON.stringify({ result: { content: [{ type: "text", text: JSON.stringify({ ucp: { status: "error" }, messages: [{ type: "error", content: "product_not_found" }] }) }] } }));
  await assert.rejects(scrapeProduct(ucpProduct.url), /product_not_found/);
});

test("restaura fichas de un checkpoint parcial y guarda cada ficha nueva", async (t) => {
  const urls = Array.from({ length: 26 }, (_, index) => `https://avinari.cl/products/checkpoint-${index}`);
  const product = { ...ucpProduct, url: urls[24] };
  const results = new Map([[urls[24], { product }]]);
  const saved = [];
  let calls = 0;
  t.mock.method(global, "fetch", async () => {
    calls += 1;
    return mcpResponse([{ ...ucpProduct, url: urls[25], handle: "checkpoint-25" }]);
  });
  const batch = await scrapeDirectCatalogPage(2, {
    urls,
    results,
    onProduct: async (url, result) => saved.push({ url, result }),
  });
  assert.equal(calls, 1);
  assert.equal(batch.products.length, 2);
  assert.equal(saved[0].url, urls[25]);
  assert.equal(saved[0].result.product.url, urls[25]);
  assert.equal(results.size, 2);
});

test("respeta Retry-After y reintenta HTTP 429 antes de fallar el lote", async (t) => {
  let calls = 0;
  let until;
  t.mock.method(global, "fetch", async () => {
    calls += 1;
    return calls === 1 ? new Response("rate limited", { status: 429, headers: { "retry-after": "0" } }) : mcpResponse([ucpProduct]);
  });
  const started = Date.now();
  const data = await searchCatalog({ query: `handle:${ucpProduct.handle}`, onRateLimit: async (value) => { until = value; } });
  assert.equal(data.products[0].url, ucpProduct.url);
  assert.equal(calls, 2);
  assert.ok(until >= started + 1000);
});

test("conserva también Retry-After cuando se agotan los reintentos", async (t) => {
  let calls = 0;
  const deadlines = [];
  t.mock.method(global, "fetch", async () => {
    calls += 1;
    return new Response("rate limited", { status: 429, headers: { "retry-after": calls === 4 ? "3600" : "0" } });
  });
  await assert.rejects(searchCatalog({ onRateLimit: async (until) => deadlines.push(until) }), /HTTP 429/);
  assert.equal(calls, 4);
  assert.equal(deadlines.length, 4);
  assert.ok(deadlines[3] > Date.now() + 3599000);
});
