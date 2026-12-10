/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const loadSource = require("./load-source.cjs");
const source = file => path.resolve(__dirname, "../src", file);
const product = { id: "perfume-1", name: "Yara", brand: "Lattafa", unit: "100 ml", notes: [] };

test("detalle y comparador mantienen todos los enlaces externos con seguimiento", () => {
  const seen = [];
  const { OutboundLink } = loadSource(source("shared/analytics/OutboundLink.tsx"));
  const cache = new Map([[source("shared/analytics/OutboundLink.tsx"), { exports: {
    OutboundLink: props => { seen.push(props); return OutboundLink(props); },
  } }]]);
  const { ProductDetail } = loadSource(source("features/catalog/components/ProductDetail.tsx"), cache);
  const prices = [
    { storeId: "silk-online", storeName: "Silk Perfumes", price: 20000, available: true, productUrl: "https://silk.test/yara" },
    { storeId: "ripley-online", storeName: "Ripley", price: 25000, available: true, productUrl: "https://ripley.test/yara" },
  ];
  const html = renderToStaticMarkup(React.createElement(ProductDetail, { productId: product.id, initialResult: {
    product, prices, minPrice: 20000, maxPrice: 25000, history: [], affiliateLinks: [],
  } }));
  assert.equal(seen.length, 3, "botón de mejor oferta y cada fila del comparador");
  assert.deepEqual(seen.map(({ store, productId, page }) => ({ store, productId, page })), [
    { store: "silk-online", productId: product.id, page: "detail" },
    { store: "silk-online", productId: product.id, page: "comparison" },
    { store: "ripley-online", productId: product.id, page: "comparison" },
  ]);
  for (const price of prices) assert.ok(html.includes(`href="${price.productUrl}" target="_blank" rel="noopener noreferrer"`));
});

test("monitoreo muestra selector 7/30, tiendas, perfumes y afiliados separados", () => {
  const clicks = { total: 8, mercadolibre: 3, byStore: [{ store: "mercadolibre", clicks: 3 }, { store: "silk-cl", clicks: 5 }], byProduct: [{ productId: product.id, clicks: 8, mercadolibre: 3 }] };
  const cache = new Map([[source("features/admin/AdminContext.tsx"), { exports: { useAdmin: () => ({
    items: [{ product }], loadingMetrics: false, metrics: {
      users: {}, views: { series: [], monthly: [], topPages: [] }, ads: {}, outboundClicks: { last7Days: clicks, last30Days: clicks },
    },
  }) } }]]);
  const { MonitoringSection } = loadSource(source("features/admin/components/MonitoringSection.tsx"), cache);
  const html = renderToStaticMarkup(React.createElement(MonitoringSection));
  assert.match(html, /Clics hacia tiendas/);
  assert.match(html, /value="7"[^>]*>7 días/);
  assert.match(html, /value="30"[^>]*>30 días/);
  assert.match(html, /Mercado Libre \(afiliados\): 3/);
  assert.match(html, /Silk Perfumes/);
  assert.match(html, /Lattafa Yara 100 ml/);
  assert.match(html, /href="\/perfumes\/perfume-1"/);
  assert.match(html, /8 · ML: 3/);
});
