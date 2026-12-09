const test = require("node:test");
const assert = require("node:assert/strict");
const {
  assertAvinariUrl,
  buildAvinariUcpEndpoint,
  normalizeProduct,
  parsePrice,
  extractPresentation,
} = require("../src/services/avinariScraper");
const { samePerfume } = require("../src/models/productMatcher");

// Producto real devuelto por el endpoint UCP de avinari.cl (consultado para
// construir este scraper), recortado a lo que usa normalizeProduct.
const ucpProduct = {
  id: "gid://shopify/Product/10480476979381",
  title: "French Avenue Axis Edp 100ml Unisex",
  url: "https://avinari.cl/products/french-avenue-axis-edp-100ml-unisex",
  handle: "french-avenue-axis-edp-100ml-unisex",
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
  assert.equal(product.raw.brandSource, "collection");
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

test("prioriza una colección de marca de Avinari cuando está disponible", () => {
  const product = normalizeProduct({
    ...ucpProduct,
    title: "Armaf Dubai Nights Umbra Edp 100ml Hombre",
    collections: [
      { handle: "perfumes", title: "PERFUMES" },
      { handle: "para-ellos", title: "PERFUMES HOMBRE" },
      { handle: "armaf", title: "ARMAF" },
    ],
  });
  assert.equal(product.brand, "Armaf");
  assert.equal(product.raw.brandSource, "collection");
});

test("ignora colecciones de categoría genéricas como edición o temporada", () => {
  const product = normalizeProduct({
    ...ucpProduct,
    title: "Afnan Souvenir Desert Rose Edp 100ml Mujer",
    collections: [
      { handle: "perfumes", title: "PERFUMES" },
      { handle: "para-ellas", title: "PERFUMES MUJER" },
      { handle: "verano-2026", title: "PERFUMES VERANO 2026" },
      { handle: "afnan", title: "AFNAN" },
      { handle: "arabes", title: "PERFUMES ARABES" },
    ],
  });
  assert.equal(product.brand, "Afnan");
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
