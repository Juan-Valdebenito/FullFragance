const test = require("node:test");
const assert = require("node:assert/strict");
const { splitStoreProducts, comparableProducts, mergeRows } = require("../src/models/catalogPrune");

const product = (source, sku, name, presentation = "100 ml") => ({ source, sku, brand: "Dior", name, presentation });

test("guarda sólo los perfumes que otra tienda también vende", async () => {
  const incoming = [
    product("paris-cl", "p1", "Dior Sauvage Eau de Toilette 100 ml"),
    product("paris-cl", "p2", "Dior Fahrenheit Eau de Toilette 100 ml"),
  ];
  const others = new Map([["falabella-cl", [product("falabella-cl", "f1", "Sauvage EDT 100ml")]]]);

  const { keep, singles } = await splitStoreProducts("paris-cl", incoming, others, 2);

  assert.deepEqual(keep.map((item) => item.sku), ["p1"]);
  assert.deepEqual(singles.map((item) => item.sku), ["p2"]);
});

test("empareja con la lista de perfumes de una sola tienda de otra tienda", async () => {
  // Fahrenheit sólo quedó en catalog_singles de Falabella: igual cuenta.
  const incoming = [product("paris-cl", "p2", "Dior Fahrenheit Eau de Toilette 100 ml")];
  const stored = new Map([["falabella-cl", []]]);
  const singles = new Map([["falabella-cl", [{ source: "falabella-cl", sku: "f2", brand: "Dior", name: "Fahrenheit EDT", presentation: "100 ml" }]]]);

  const { keep } = await splitStoreProducts("paris-cl", incoming, mergeRows(stored, singles), 2);

  assert.deepEqual(keep.map((item) => item.sku), ["p2"]);
});

test("no cuenta los datos viejos de la misma tienda", async () => {
  const incoming = [product("paris-cl", "p1", "Dior Sauvage Eau de Toilette 100 ml")];
  const others = new Map([["paris-cl", [product("paris-cl", "old", "Dior Sauvage Eau de Toilette 100 ml")]]]);

  const { keep, singles } = await splitStoreProducts("paris-cl", incoming, others, 2);

  assert.equal(keep.length, 0);
  assert.equal(singles.length, 1);
});

test("con mínimo 1 guarda todo", async () => {
  const incoming = [product("paris-cl", "p1", "Dior Sauvage")];
  const { keep, singles } = await splitStoreProducts("paris-cl", incoming, new Map(), 1);
  assert.equal(keep.length, 1);
  assert.equal(singles.length, 0);
});

test("comparableProducts devuelve los mismos objetos de entrada", async () => {
  const a = product("paris-cl", "p1", "Dior Sauvage Eau de Toilette 100 ml");
  const b = product("falabella-cl", "f1", "Sauvage EDT 100ml");
  const c = product("ripley-cl", "r1", "Dior Fahrenheit 100 ml");
  const comparable = await comparableProducts(new Map([["paris-cl", [a]], ["falabella-cl", [b]], ["ripley-cl", [c]]]));
  assert.ok(comparable.has(a));
  assert.ok(comparable.has(b));
  assert.ok(!comparable.has(c));
});
