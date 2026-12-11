/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const load = require("./load-source.cjs");
const { DupePanel } = load(path.resolve(__dirname, "../src/features/catalog/components/DupePanel.tsx"));
const { ProductDetail } = load(path.resolve(__dirname, "../src/features/catalog/components/ProductDetail.tsx"));
const product = { id: "dupe", name: "Alternativa", brand: "Lattafa", unit: "100 ml", imageUrl: "https://example.com/dupe.jpg" };
const item = { id: "pair", product, source: "tienda", verified: false, sharedNotes: [{ id: "n1", name: "Bergamota" }], minPrice: 20000, stores: 2, savings: 80000 };
const render = data => renderToStaticMarkup(React.createElement(DupePanel, { data }));
test("sin relaciones no renderiza nada", () => {
  assert.equal(render(null), "");
  assert.equal(render({ inspirations: [], alternatives: [] }), "");
});
test("original muestra notas, precio, ahorro en CLP y enlace interno accesible", () => {
  const html = render({ inspirations: [], alternatives: [item] });
  for (const text of [/Alternativas inspiradas en este perfume/, /1 nota en común/, /Nota en común: Bergamota/, /Dato de la tienda/, /Desde \$20\.000<\/strong><span>en 2 tiendas/, /ahorras hasta <b>\$80\.000<\/b> frente al original/, /href="\/perfumes\/dupe"/, /no son equivalencias oficiales/]) assert.match(html, text);
  assert.doesNotMatch(html.replace(/<[^>]*>/g, ""), /%|muy similar|similitud estimada/i);
  assert.match(html, /Ver perfume <span aria-hidden="true">→<\/span>/);
  assert.doesNotMatch(html, /↗/);
});
test("dupe muestra original verificado; sin precio nunca imprime cero", () => {
  const html = render({ inspirations: [{ ...item, product: { ...product, id: "original", name: "Original" }, verified: true, minPrice: null, savings: null, sharedNotes: [] }], alternatives: [] });
  assert.match(html, /Inspirado en Original/);
  assert.match(html, /Verificado por FullFragance/);
  assert.match(html, /Sin precio disponible/);
  assert.doesNotMatch(html, /\$0|Ahorro/);
  assert.doesNotMatch(html, /notas? en común|Notas en común/i);
});
test("ProductDetail incluye dupes en el HTML inicial", () => {
  const html = renderToStaticMarkup(React.createElement(ProductDetail, { productId: "original", initialResult: {
    product: { ...product, id: "original", name: "Original" }, prices: [], history: [],
    dupes: { productId: "original", inspirations: [], alternatives: [item] },
  } }));
  assert.match(html, /Alternativas inspiradas en este perfume/);
  assert.match(html, /Bergamota/);
  assert.match(html, /<img[^>]+src="https:\/\/example\.com\/dupe\.jpg"/);
  assert.match(html, /Desde \$20\.000<\/strong><span>en 2 tiendas/);
});
test("alternativas se entregan en HTML con control de expansión cerrado", () => {
  const alternatives = Array.from({ length: 6 }, (_, i) => ({ ...item, id: `pair-${i}`, product: { ...product, id: `dupe-${i}`, name: `Alternativa ${i}` } }));
  const html = render({ inspirations: [], alternatives });
  for (let i = 0; i < 6; i++) assert.match(html, new RegExp(`href="/perfumes/dupe-${i}"`));
  assert.match(html, /data-expanded="false"/);
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /Ver más alternativas \(5\)/);
  assert.match(html, /Ver más alternativas \(2\)/);
  assert.doesNotMatch(render({ inspirations: [], alternatives: [item] }), /aria-expanded/);
});
