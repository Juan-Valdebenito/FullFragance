/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const load = require("./load-source.cjs");
const { toProduct } = load(path.resolve(__dirname, "../src/features/catalog/components/CatalogExplorer.tsx"));
const { ProductCard } = load(path.resolve(__dirname, "../src/features/catalog/components/ProductCard.tsx"));
const item = available => ({
  product: { id: "p1", brand: "Dior", name: "Homme", unit: "100 ml", available, matchedStores: 2 },
  prices: [{ storeId: "silk", storeName: "Silk", price: 20000, available: false }, { storeId: "ripley", storeName: "Ripley", price: 25000, available }],
});
const render = available => renderToStaticMarkup(React.createElement(ProductCard, { product: toProduct(item(available)) }));

test("todas las tiendas agotadas: badge y últimos precios, sin afirmar más barato", () => {
  const html = render(false);
  assert.match(html, />Sin stock<\/span>/);
  assert.match(html, /Últimos precios conocidos/);
  assert.match(html, /20\.000/);
  assert.doesNotMatch(html, /Más barato en/);
  assert.match(html, /href="\/perfumes\/p1"/);
});

test("stock parcial o desconocido: tarjeta sin aviso de agotado", () => {
  for (const available of [true, undefined]) {
    const html = render(available);
    assert.doesNotMatch(html, /Sin stock|Últimos precios conocidos/);
  }
});

test("agotado sin precio conocido no anuncia precio pendiente", () => {
  const product = { ...toProduct(item(false)), prices: [] };
  const html = renderToStaticMarkup(React.createElement(ProductCard, { product }));
  assert.match(html, /<strong>Sin stock<\/strong>/);
  assert.doesNotMatch(html, /Precio pendiente|Últimos precios conocidos/);
});
