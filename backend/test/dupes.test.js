const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const metadata = new Map();
const db = require("../src/data/pgDatabase");
db.query = async (sql, values = []) => {
  if (sql.startsWith("INSERT INTO app_metadata")) { metadata.set(values[0], values[1]); return { rows: [] }; }
  if (sql.includes("FROM app_metadata WHERE starts_with")) return { rows: [...metadata].filter(([key]) => key.startsWith(values[0])).map(([key, value]) => ({ key, value })) };
  return { rows: [] };
};
const original = { id: "original", aliases: ["old-original"], name: "Original", brand: "Marca", imageUrl: "https://example.com/original.jpg", notes: ["n1", "n2"], notesInferred: false };
const dupe = { id: "dupe", aliases: ["old-dupe"], name: "Dupe", brand: "Lattafa", imageUrl: "https://example.com/dupe.jpg", imageUrls: ["https://example.com/dupe.jpg", "https://example.com/otro.jpg"], notes: ["n1", "n3"], notesInferred: false };
const notes = [{ id: "n1", name: "Bergamota" }, { id: "n2", name: "Rosa" }];
const catalog = require("../src/models/catalogRepository");
catalog.getProducts = async () => [original, dupe];
catalog.getProductById = async id => [original, dupe].find(p => p.id === id || p.aliases.includes(id));
catalog.getOlfactoryNotes = async () => notes;
let outOfStock = false;
const search = require("../src/models/catalogSearch");
search.comparisonsByIds = async () => [
  { product: original, prices: [{ storeId: "a", price: 100000, available: true }] },
  { product: dupe, prices: [{ storeId: "a", price: 20000, available: !outOfStock }, { storeId: "a", price: 21000, available: !outOfStock }, { storeId: "b", price: 1000, available: false }] },
];
const repository = require("../src/models/dupeRepository");
const service = require("../src/models/dupeService");
const users = require("../src/models/userRepository");
users.findById = async id => ({ id, role: id === "admin" ? "admin" : "customer", sessionVersion: 0 });
users.toPublic = user => user;
const { signToken } = require("../src/utils/jwt");
const app = require("../src/app");
const valid = { originalProductId: "old-original", dupeProductId: "old-dupe", source: "tienda", verified: false, active: true };

test("notas sólo explícitamente curadas; precio vigente por tienda y sin agotados", () => {
  assert.deepEqual(service.sharedNotes(original, dupe, notes), [notes[0]]);
  for (const inferred of [true, undefined]) {
    assert.deepEqual(service.sharedNotes({ ...original, notesInferred: inferred }, dupe, notes), []);
    assert.deepEqual(service.sharedNotes(original, { ...dupe, notesInferred: inferred }, notes), []);
  }
  assert.deepEqual(service.currentPrice({ prices: [{ storeId: "a", price: 1000, available: false }, { storeId: "b", price: 20000 }, { storeId: "b", price: 21000 }, { storeId: "c", price: 0 }] }), { minPrice: 20000, stores: 1 });
});

test("lectura recíproca por aliases, sin inferidas, desactivación inmediata y auth admin", async () => {
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = (url, method = "GET", body, role) => fetch(base + url, { method,
    headers: { "Content-Type": "application/json", ...(role ? { Authorization: `Bearer ${signToken({ sub: role, mfa: role === "admin" })}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  try {
    for (const [path, method] of [["/dupes", "GET"], ["/dupes", "POST"], ["/dupes/test", "PUT"]]) {
      assert.equal((await call(path, method, method === "GET" ? undefined : valid)).status, 401);
      assert.equal((await call(path, method, method === "GET" ? undefined : valid, "customer")).status, 403);
    }
    assert.equal((await call("/catalog/dupes/missing")).status, 404);
    assert.deepEqual((await (await call("/catalog/dupes/original")).json()).alternatives, []);
    const created = await call("/dupes", "POST", valid, "admin");
    assert.equal(created.status, 201);
    const saved = (await created.json()).relation;
    assert.equal(saved.originalProductId, "original");
    assert.equal(saved.dupeProductId, "dupe");
    assert.ok(saved.createdAt && saved.updatedAt);
    assert.equal((await call("/dupes", "POST", { ...valid, dupeProductId: "dupe" }, "admin")).status, 409);
    for (const bad of [{ source: "otra" }, { verified: true }, { active: "true" }, { dupeProductId: "missing" }, { dupeProductId: "original" }]) {
      assert.equal((await call(`/dupes/${saved.id}`, "PUT", { ...valid, ...bad }, "admin")).status, 400);
    }
    const result = await call("/catalog/dupes/old-original");
    assert.equal(result.headers.get("cache-control"), "no-store");
    const data = await result.json();
    assert.equal(data.productId, "original");
    assert.equal(data.alternatives[0].product.id, "dupe");
    assert.equal(data.alternatives[0].product.imageUrl, dupe.imageUrl);
    assert.deepEqual(data.alternatives[0].product.imageUrls, dupe.imageUrls);
    assert.equal(data.alternatives[0].minPrice, 20000);
    assert.equal(data.alternatives[0].stores, 1);
    assert.equal(data.alternatives[0].savings, 80000);
    assert.deepEqual(data.alternatives[0].sharedNotes, [notes[0]]);
    const inverse = await service.forProduct("old-dupe");
    assert.equal(inverse.inspirations[0].product.id, "original");
    assert.equal(inverse.inspirations[0].product.imageUrl, original.imageUrl);
    assert.deepEqual(inverse.inspirations[0].product.imageUrls, []);
    dupe.notesInferred = true;
    assert.deepEqual((await service.forProduct("dupe")).inspirations[0].sharedNotes, []);
    dupe.notesInferred = false;
    outOfStock = true;
    assert.equal((await service.forProduct("original")).alternatives.length, 0);
    assert.equal((await service.forProduct("dupe")).inspirations.length, 0);
    outOfStock = false;
    const verified = await call(`/dupes/${saved.id}`, "PUT", { ...valid, source: "verificado", verified: true }, "admin");
    assert.equal(verified.status, 200);
    assert.equal((await service.forProduct("original")).alternatives[0].source, "verificado");
    assert.equal((await call(`/dupes/${saved.id}`, "PUT", { ...valid, active: false }, "admin")).status, 200);
    assert.equal((await service.forProduct("original")).alternatives.length, 0);
    const listed = await call("/dupes", "GET", undefined, "admin");
    assert.equal(listed.headers.get("cache-control"), "private, no-store");
    assert.equal((await listed.json()).relations.find(row => row.id === saved.id).active, false);
    assert.equal((await call("/dupes/missing", "PUT", valid, "admin")).status, 404);
  } finally { metadata.clear(); outOfStock = false; server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test("la semilla usa sólo afirmaciones de tienda sin verificarlas", () => {
  const seed = require("../src/data/dupes/seed.json");
  assert.ok(seed.length > 0);
  assert.equal(new Set(seed.map(row => `${row.originalProductId}:${row.dupeProductId}`)).size, seed.length);
  assert.ok(seed.every(row => row.source === "tienda" && row.verified === false && row.evidence.startsWith("Inspirado en ")));
});

test("app_metadata prevalece sobre semilla sin duplicar pares", async () => {
  const seed = require("../src/data/dupes/seed.json");
  try {
    await repository.save({ ...seed[0], active: false });
    const rows = await repository.list();
    assert.equal(rows.length, seed.length);
    assert.equal(rows.find(row => row.id === seed[0].id).active, false);
  } finally { metadata.clear(); }
});

test("extracción excluye marketing, marca incompleta y versiones distintas", () => {
  const { generate } = require("../scripts/generate-dupes");
  const original = { id: "o", brand: "Dior", name: "Dior Sauvage EDP 100 ml", source: "multi-store" };
  const dupe = { id: "d", brand: "Lattafa", name: "Perfume 100 ml", description: "Inspirado en Dior Sauvage. Notas de salida: Bergamota" };
  assert.equal(generate([original, dupe]).seed.length, 1);
  for (const description of ["Inspirado en el Mediterráneo.", "Inspirado en Sauvage.", "Inspirado en Dior Sauvage Elixir.", "Inspirado en Dior Sauvage EDT."]) {
    assert.equal(generate([original, { ...dupe, description }]).seed.length, 0, description);
  }
  assert.equal(generate([original, { ...dupe, brand: "Chanel" }]).seed.length, 0);
  assert.equal(generate([{ ...original, source: undefined }, dupe]).seed.length, 0);
  assert.equal(generate([{ ...original, gender: "Masculino" }, { ...dupe, gender: "Femenino" }]).seed.length, 0);
});
