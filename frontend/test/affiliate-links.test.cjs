/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { ProductDetail } = require("./load-source.cjs")(path.resolve(__dirname, "../src/features/catalog/components/ProductDetail.tsx"));
const product = { id: "p1", name: "Perfume", brand: "Marca", unit: "100 ml" };
const prices = [
  { storeId: "silk-online", storeName: "Silk Perfumes", price: 20000, available: true },
  { storeId: "ripley-online", storeName: "Ripley", price: 25000, available: true },
  { storeId: "sold-out", storeName: "Agotada", price: 10000, available: false },
];
const link = { id: "1", name: "Perfume", affiliateUrl: "https://meli.la/AbC123", productId: "p1", manualPrice: null, priceUpdatedAt: null, category: "perfume", active: true };
const render = (affiliateLinks, compared = prices) => renderToStaticMarkup(React.createElement(ProductDetail, {
  productId: product.id, initialResult: { product, prices: compared, history: [], affiliateLinks },
}));
const rows = html => html.match(/<ol[^>]*>(.*?)<\/ol>/)?.[1].match(/<li[^>]*>.*?<\/li>/g) ?? [];
const meliRows = html => rows(html).filter(row => row.includes("Mercado Libre"));

function assertComparisonUnchanged(html) {
  assert.match(html, /3 tiendas comparadas/);
  assert.match(html, /Mejor precio hoy · <strong>Silk Perfumes<\/strong>/);
  assert.match(html, /\$5\.000 menos que la siguiente tienda/);
  assert.equal((html.match(/<small[^>]*>Mejor precio<\/small>/g) ?? []).length, 1);
  assert.match(rows(html).find(row => row.includes("Silk Perfumes")), /<small[^>]*>Mejor precio<\/small>/);
  assert.doesNotMatch(meliRows(html).join(""), /Mejor precio|Sin stock/);
  assert.doesNotMatch(html, /Enlace de afiliado|Podemos recibir|actualizado manualmente|Ver en Mercado Libre|Ver precio en Mercado Libre/);
}

test("Mercado Libre sin precio comparte la lista y queda primero con Ver precio", () => {
  const html = render([link]);
  assert.match(html, /Precios en 4 tiendas/);
  assert.equal(meliRows(html).length, 1);
  assert.equal(rows(html)[0], meliRows(html)[0]);
  assert.match(meliRows(html)[0], /<strong>Mercado Libre<\/strong>.*<small[^>]*>Precio en la tienda<\/small>.*<strong[^>]*>Ver precio<\/strong>.*Ver tienda/);
  assert.match(meliRows(html)[0], /href="https:\/\/meli.la\/AbC123" target="_blank" rel="sponsored noopener noreferrer"/);
  assertComparisonUnchanged(html);
});

test("precios manuales menores o mayores no alteran mejor precio ni ahorro", () => {
  for (const manualPrice of [9990, 99990]) {
    const html = render([{ ...link, manualPrice }]);
    assert.match(html, /Precios en 4 tiendas/);
    assert.match(meliRows(html)[0], new RegExp(manualPrice === 9990 ? "9\\.990" : "99\\.990"));
    assert.doesNotMatch(meliRows(html)[0], /Ver precio/);
    assert.equal(rows(html)[0], meliRows(html)[0]);
    assertComparisonUnchanged(html);
  }
});

test("enlaces inactivos o sin asociar no aparecen ni cuentan", () => {
  const html = render([{ ...link, active: false }, { ...link, productId: null }]);
  assert.match(html, /Precios en 3 tiendas/);
  assert.equal(meliRows(html).length, 0);
});

test("sin tiendas comparadas el afiliado no se convierte en mejor precio", () => {
  const html = render([{ ...link, manualPrice: 9990 }], []);
  assert.equal(meliRows(html).length, 1);
  assert.doesNotMatch(html, /Mejor precio|tiendas comparadas|menos que la siguiente/);
});

test("todos los enlaces de Mercado Libre preceden a las tiendas, tengan precio o no", () => {
  const html = render([link, { ...link, id: "2", manualPrice: 19990 }]);
  assert.match(html, /Precios en 5 tiendas/);
  assert.equal(meliRows(html).length, 2);
  assert.deepEqual(rows(html).slice(0, 2), meliRows(html));
  assertComparisonUnchanged(html);
});
