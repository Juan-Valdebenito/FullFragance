/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const load = require("./load-source.cjs");
const component = name => path.resolve(__dirname, `../src/features/catalog/components/${name}.tsx`);
const product = { id: "p1", brand: "Dior", name: "Homme", unit: "100 ml", notes: [], matchedStores: 1 };
const item = available => ({ product, prices: [{ storeId: "silk", storeName: "Silk", price: 20000, available }], history: [] });
const render = (Component, props) => renderToStaticMarkup(React.createElement(Component, props));

function withAccounts(t, enabled) {
  const previous = process.env.NEXT_PUBLIC_ACCOUNTS_ENABLED;
  process.env.NEXT_PUBLIC_ACCOUNTS_ENABLED = enabled ? "true" : "false";
  t.after(() => {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_ACCOUNTS_ENABLED;
    else process.env.NEXT_PUBLIC_ACCOUNTS_ENABLED = previous;
  });
  return new Map();
}

test("cuentas cerradas: tarjetas y detalle conservan corazón sin seguimiento ni promesas de avisos", t => {
  const cache = withAccounts(t, false);
  const { CatalogCard, WatchButton } = load(component("CatalogCard"), cache);
  const { ProductCard } = load(component("ProductCard"), cache);
  const { toProduct } = load(component("CatalogExplorer"), cache);
  const { ProductDetail } = load(component("ProductDetail"), cache);
  const { SinceLastVisit } = load(component("SinceLastVisit"), cache);
  assert.equal(render(WatchButton, { id: "p1" }), "");
  assert.equal(render(SinceLastVisit), "");
  for (const available of [true, false]) {
    const comparison = item(available);
    const surfaces = [
      render(CatalogCard, { item: comparison }),
      render(ProductCard, { product: toProduct(comparison) }),
      render(ProductDetail, { productId: "p1", initialResult: comparison }),
    ];
    for (const html of surfaces) {
      assert.match(html, /aria-label="Guardar en favoritos"/);
      assert.doesNotMatch(html, /Avísame si baja|Siguiendo precio|te mostramos si vuelve o baja/);
    }
  }
});

test("abrir cuentas reactiva el seguimiento en tarjeta y detalle sin borrar la función", t => {
  const cache = withAccounts(t, true);
  const { CatalogCard, WatchButton } = load(component("CatalogCard"), cache);
  const { ProductDetail } = load(component("ProductDetail"), cache);
  assert.match(render(WatchButton, { id: "p1" }), /Avísame si baja/);
  assert.match(render(CatalogCard, { item: item(true) }), /Avísame si baja/);
  assert.match(render(ProductDetail, { productId: "p1", initialResult: item(true) }), /Avísame si baja/);
  assert.match(render(ProductDetail, { productId: "p1", initialResult: item(false) }), /te mostramos si vuelve o baja/);
});
