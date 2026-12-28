/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const load = require("./load-source.cjs");
const src = file => path.resolve(__dirname, "../src", file);
const { priceInsight } = load(src("features/catalog/domain/priceInsight.ts"));
const { CAMPAIGNS, campaignBySlug, campaignStatus } = load(src("features/campaigns/campaigns.ts"));

const history = (amounts, storeName = "A", available = true) => amounts.map((price, i) => ({
  date: `2026-12-${String(i + 1).padStart(2, "0")}`, price, storeId: storeName, storeName, available,
}));
const offer = (price, available = true) => [{ storeId: "A", storeName: "A", price, available }];
const base = [100, 100, 100, 100, 100, 100, 100, 100, 80, 120];

test("el veredicto compara el precio de hoy con el historial", () => {
  const verdict = price => priceInsight(offer(price), history(base)).verdict;
  assert.equal(verdict(80), "lowest");
  assert.equal(verdict(90), "below");
  assert.equal(verdict(100), "typical");
  assert.equal(verdict(115), "above");
  assert.equal(priceInsight(offer(100), history(Array(10).fill(100))).verdict, "flat");
});

test("sin historial suficiente o sin stock no hay veredicto", () => {
  assert.equal(priceInsight(offer(100), history(base.slice(0, 9))), null);
  assert.equal(priceInsight(offer(100, false), history(base)), null);
});

test("los precios agotados no cuentan y un empate no declara líder", () => {
  const soldOut = priceInsight(offer(100), [...history(base), ...history(Array(10).fill(10), "B", false)]);
  assert.equal(soldOut.lowest, 80);
  assert.deepEqual(soldOut.leader, { storeName: "A", dates: 10 });
  assert.equal(priceInsight(offer(100), [...history(base), ...history(base, "B")]).leader, null);
});

test("la ficha no publica la descripción de la tienda ni un 0 suelto", () => {
  const { ProductDetail } = load(src("features/catalog/components/ProductDetail.tsx"));
  const html = renderToStaticMarkup(React.createElement(ProductDetail, { productId: "p", initialResult: {
    product: { id: "p", name: "Perfume", brand: "Marca", unit: "100 ml", description: "Texto copiado de la tienda" },
    prices: offer(80), minPrice: 80, maxPrice: 80, history: [], storeHistory: history(base),
    dupes: { productId: "p", inspirations: [], alternatives: [] },
  } }));
  assert.ok(!html.includes("Texto copiado"));
  assert.ok(!/>0</.test(html));
  assert.match(html, /Conviene comprarlo hoy/);
});

test("la página cyber cubre sus tres fechas sin darse por terminada entre ellas", () => {
  const cyber = campaignBySlug("cyber-y-black-friday");
  assert.equal(campaignStatus(cyber, new Date(2026, 5, 2)).active, true);
  assert.equal(campaignStatus(cyber, new Date(2026, 9, 5)).active, true);
  assert.equal(campaignStatus(cyber, new Date(2026, 10, 27)).active, true);
  assert.equal(campaignStatus(cyber, new Date(2026, 5, 20)).start.getMonth(), 8);
  const after = campaignStatus(cyber, new Date(2026, 11, 10));
  assert.equal(after.active, false);
  assert.equal(after.year, 2026);
  for (const campaign of CAMPAIGNS) for (let m = 0; m < 12; m++) assert.ok(campaignStatus(campaign, new Date(2026, m, 15)).start);
});
