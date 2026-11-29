const test = require("node:test");
const assert = require("node:assert/strict");
const { rankTrendingPerfumes, productIdFromPage } = require("../src/models/trendingPerfumes");

function product(id, overrides = {}) {
  return { id, name: id, available: true, basePrice: 50000, aliases: [id], ...overrides };
}

const view = (page) => ({ page });

test("extrae el id del perfume desde la ruta de la ficha", () => {
  assert.equal(productIdFromPage("/perfumes/falabella-80765860"), "falabella-80765860");
  assert.equal(productIdFromPage("/perfumes/alisha-8435415062190?ref=home"), "alisha-8435415062190");
  assert.equal(productIdFromPage("/dashboard"), null);
  assert.equal(productIdFromPage(undefined), null);
});

test("ordena los perfumes por cantidad de vistas", () => {
  const index = new Map([
    ["a", product("a")],
    ["b", product("b")],
  ]);
  const rows = [view("/perfumes/a"), view("/perfumes/b"), view("/perfumes/b"), view("/perfumes/a"), view("/perfumes/b")];

  const ranked = rankTrendingPerfumes(rows, index);

  assert.deepEqual(ranked.map((entry) => [entry.product.id, entry.views]), [["b", 3], ["a", 2]]);
});

test("suma las vistas de alias de distintas tiendas bajo el perfume fusionado", () => {
  const merged = product("falabella-1", { aliases: ["falabella-1", "silk-arma190"] });
  const index = new Map([
    ["falabella-1", merged],
    ["silk-arma190", merged],
  ]);
  const rows = [view("/perfumes/falabella-1"), view("/perfumes/silk-arma190")];

  const ranked = rankTrendingPerfumes(rows, index);

  assert.deepEqual(ranked, [{ product: merged, views: 2 }]);
});

test("descarta perfumes agotados, sin precio real o no catalogados", () => {
  const index = new Map([
    ["agotado", product("agotado", { available: false })],
    ["sin-precio", product("sin-precio", { basePrice: 0 })],
  ]);
  const rows = [view("/perfumes/agotado"), view("/perfumes/sin-precio"), view("/perfumes/fantasma")];

  assert.deepEqual(rankTrendingPerfumes(rows, index), []);
});

test("respeta el límite pedido", () => {
  const index = new Map(["a", "b", "c"].map((id) => [id, product(id)]));
  const rows = ["a", "b", "c"].map((id) => view(`/perfumes/${id}`));

  assert.equal(rankTrendingPerfumes(rows, index, 2).length, 2);
});
