/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { shortName, summarizeOffers } = require("./load-source.cjs")(path.resolve(__dirname, "../src/features/catalog/domain/display.ts"));

test("shortName quita marca, concentración, género y tamaño", () => {
  assert.equal(shortName("Antonio Banderas Blue Seduction EDT 100 ml Hombre", "Antonio Banderas"), "Blue Seduction");
  assert.equal(shortName("Lattafa Khamrah Eau de Parfum 100ml", "Lattafa"), "Khamrah");
  assert.equal(shortName("Good Girl EDP 80 ml", "Carolina Herrera"), "Good Girl");
  assert.equal(shortName("Perfume Lucky Number 6 EDP 30 ml de Liz Claiborne para Mujer", "Liz Claiborne"), "Lucky Number 6");
});

test("una tarjeta sólo queda sin stock cuando todas las tiendas están agotadas", () => {
  const partial = summarizeOffers([
    { storeId: "a", storeName: "A", price: 10000, available: false },
    { storeId: "b", storeName: "B", price: 30000, available: true },
  ]);
  assert.equal(partial.soldOut, false);
  assert.equal(partial.best.storeName, "B");
  assert.equal(partial.next, null);
  assert.equal(partial.savings, 0);

  const all = summarizeOffers([
    { storeId: "a", storeName: "A", price: 10000, available: false },
    { storeId: "b", storeName: "B", price: 30000, available: false },
  ]);
  assert.equal(all.soldOut, true);
});

test("el ahorro se mide contra la segunda tienda con stock, no contra la más cara", () => {
  const summary = summarizeOffers([
    { storeId: "a", storeName: "A", price: 20000, available: true },
    { storeId: "b", storeName: "B", price: 25000, available: true },
    { storeId: "c", storeName: "C", price: 60000, available: true },
  ]);
  assert.equal(summary.best.storeName, "A");
  assert.equal(summary.next.storeName, "B");
  assert.equal(summary.savings, 5000);
});

test("muestra hasta tres tiendas con stock después de la más barata", () => {
  const prices = [60000, 20000, 25000, 30000, 35000].map((price, i) => ({ storeId: `s${i}`, storeName: `S${i}`, price, available: true }));
  prices.push({ storeId: "x", storeName: "Agotada", price: 21000, available: false });
  const summary = summarizeOffers(prices);
  assert.deepEqual(summary.others.map(offer => offer.price), [25000, 30000, 35000]);
  assert.equal(summarizeOffers(prices.slice(0, 2)).others.length, 1);
});

test("el subtítulo de categoría lleva marcas enteras que caben sin cortar", () => {
  const { brandHint } = require("./load-source.cjs")(path.resolve(__dirname, "../src/shared/navigation/segmentSummary.ts"));
  assert.equal(brandHint(["Paco Rabanne", "Carolina Herrera", "Antonio Banderas"]), "Paco Rabanne, Carolina Herrera");
  assert.equal(brandHint(["Lattafa", "Armaf", "Rasasi", "Afnan"]), "Lattafa, Armaf, Rasasi");
  assert.equal(brandHint(["Maison Francis Kurkdjian Paris", "Xerjoff"]), "Maison Francis Kurkdjian Paris");
  assert.equal(brandHint([]), null);
});
