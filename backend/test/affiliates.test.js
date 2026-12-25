const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { categoryOf, matchEntry, indexProducts } = require("../src/models/affiliateMatcher");
const seed = require("../src/data/affiliates/mercado-libre.json");
const metadata = new Map();
const db = require("../src/data/pgDatabase");
db.query = async (sql, values = []) => {
  if (sql.startsWith("INSERT INTO app_metadata")) { metadata.set(values[0], values[1]); return { rows: [] }; }
  if (sql.includes("FROM app_metadata WHERE starts_with")) return { rows: [...metadata].filter(([key]) => key.startsWith(values[0])).map(([key, value]) => ({ key, value })) };
  return { rows: [] };
};
const product = { id: "test-product", name: "Lattafa Yara EDP 100 ml", brand: "Lattafa", unit: "100 ml", source: "multi-store", aliases: ["old-product"], offers: [{ source: "silk-cl", price: 30000, available: true }] };
const catalog = require("../src/models/catalogRepository");
catalog.getProducts = async () => [product];
catalog.getProductById = async id => [product.id, ...product.aliases].includes(id) ? product : null;
const users = require("../src/models/userRepository");
users.findById = async id => ({ id, role: id === "admin" ? "admin" : "customer", sessionVersion: 0 });
users.toPublic = user => user;
const { signToken } = require("../src/utils/jwt");
const app = require("../src/app");
const repository = require("../src/models/affiliateRepository");

test("sólo asocia una identidad exacta con marca y ml; no elige entre candidatos", () => {
  const entry = { name: product.name, category: "perfume" };
  assert.equal(matchEntry(entry, indexProducts([product])).productId, product.id);
  for (const name of ["Lattafa Yara EDP 50 ml", "Lattafa Yara EDT 100 ml", "Lattafa Yara Intense EDP 100 ml", "Armaf Yara EDP 100 ml", "Lattafa Yara EDP", "Yara 100 ml"]) {
    assert.equal(matchEntry({ ...entry, name }, [product]).status, "unmatched", name);
  }
  const result = matchEntry(entry, [product, { ...product, id: "duplicate" }]);
  assert.equal(result.status, "ambiguous"); assert.equal(result.productId, null);
});

test("sets y body mists requieren el mismo tipo y composición", () => {
  const set = { ...product, name: "Set Lattafa Yara EDP 100 ml + loción 50 ml" };
  assert.equal(categoryOf(set.name), "set");
  assert.equal(categoryOf("Lattafa Asad Collection 25 ml 4 piezas"), "set");
  assert.equal(matchEntry({ name: set.name, category: "set" }, [product]).status, "unmatched");
  assert.equal(matchEntry({ name: set.name, category: "set" }, [set]).status, "matched");
  assert.equal(matchEntry({ name: set.name.replace("50 ml", "75 ml"), category: "set" }, [set]).status, "unmatched");
  const mist = { ...product, name: "Ariana Grande Cloud Body Mist 236 ml", brand: "Ariana Grande", unit: "236 ml" };
  assert.equal(categoryOf(mist.name), "body mist");
  assert.equal(matchEntry({ name: mist.name, category: "body mist" }, [mist]).status, "matched");
  assert.equal(matchEntry({ name: mist.name, category: "perfume" }, [mist]).status, "unmatched");
});

test("la semilla conserva 266 URLs únicas y excluye las URLs sociales inválidas", () => {
  assert.equal(seed.length, 266);
  assert.equal(new Set(seed.map(entry => entry.affiliateUrl)).size, seed.length);
  assert.ok(seed.every(entry => /^https:\/\/meli\.la\/[a-zA-Z0-9]+$/.test(entry.affiliateUrl)));
  assert.ok(seed.every(entry => entry.manualPrice === null));
  const report = require("../src/data/affiliates/match-report.json");
  assert.deepEqual(report.counts, { matched: 124, ambiguous: 17, unmatched: 125 });
  assert.deepEqual(report.missing, []);
  assert.equal(report.entries.length, seed.length);
  // El reporte refleja el catálogo actual; las primeras 139 asociaciones ya
  // revisadas se conservan aunque cambien los candidatos del catálogo.
  for (const entry of seed.slice(139)) {
    const result = report.entries.find(row => row.id === entry.id);
    assert.equal(entry.productId, result.productId);
    assert.equal(result.candidates.length === 1, result.status === "matched");
  }
});

test("renueva tres listings conservando IDs y rellena los dos enlaces pendientes", () => {
  for (const [id, name, url, productId] of [
    ["28xX1Hk", "French Avenue Liquid Brun EDP 100 ml", "15wHLyt", "alisha-6290360375694"],
    ["2pFzFYp", "Lattafa Asad EDP 100 ml", "2jj2jYv", null],
    ["1gus4BS", "Al Haramain Amber Oud Gold Edition EDP 60 ml", "1xPrtUp", null],
    ["2bbo4G8", "Armaf Club de Nuit Intense Man EDP 200 ml", "2bbo4G8", "silk-armf1"],
    ["1YGguGQ", "Halloween Man EDT 125 ml", "1YGguGQ", "paris-240711999"],
  ]) {
    assert.equal(seed.filter(entry => entry.name === name).length, 1);
    const entry = seed.find(entry => entry.id === id);
    assert.equal(entry.name, name);
    assert.equal(entry.affiliateUrl, `https://meli.la/${url}`);
    assert.equal(entry.productId, productId);
  }
});

test("editar enlaces de la semilla persiste reemplazos individuales sin duplicarlos", async () => {
  metadata.clear();
  await Promise.all([
    repository.save({ ...seed[0], active: false }),
    repository.save({ ...seed[1], manualPrice: 25000, priceUpdatedAt: "2026-12-09T15:00:00.000Z" }),
  ]);
  const links = await repository.list();
  assert.equal(links.length, seed.length);
  assert.equal(links.find(entry => entry.id === seed[0].id).active, false);
  assert.equal(links.find(entry => entry.id === seed[1].id).manualPrice, 25000);
  metadata.clear();
});

test("rutas admin, edición, precio manual y detalle fuera del ranking", async () => {
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = (path, method = "GET", body, role) => fetch(base + path, {
    method, headers: { "Content-Type": "application/json", ...(role ? { Authorization: `Bearer ${signToken({ sub: role, mfa: role === "admin" })}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const valid = { name: product.name, affiliateUrl: "https://meli.la/TestLink", productId: product.id, manualPrice: 1000, category: "perfume", active: true };
  try {
    for (const [path, method, body] of [["/affiliates/admin", "GET"], ["/affiliates/admin", "POST", valid], ["/affiliates/admin/abc", "PUT", valid]]) {
      assert.equal((await call(path, method, body)).status, 401);
      assert.equal((await call(path, method, body, "customer")).status, 403);
    }
    const list = await call("/affiliates/admin", "GET", undefined, "admin");
    assert.equal(list.headers.get("cache-control"), "private, no-store");
    assert.equal((await list.json()).links.length, seed.length);
    const created = await call("/affiliates/admin", "POST", valid, "admin");
    assert.equal(created.status, 201);
    const saved = (await created.json()).link;
    assert.ok(saved.priceUpdatedAt);
    assert.equal(saved.affiliateUrl, valid.affiliateUrl);
    assert.equal((await call("/affiliates/admin", "POST", valid, "admin")).status, 409);
    for (const bad of [{ affiliateUrl: "javascript:alert(1)" }, { affiliateUrl: "https://meli.la.evil.test/Test" }, { manualPrice: -1 }, { manualPrice: 1.5 }, { manualPrice: "1000" }, { productId: "missing" }, { category: "set" }, { active: "true" }]) {
      assert.equal((await call("/affiliates/admin", "POST", { ...valid, affiliateUrl: "https://meli.la/Other", ...bad }, "admin")).status, 400);
    }
    const detail = await call(`/prices/${product.id}`);
    assert.equal(detail.headers.get("cache-control"), "no-store");
    const data = await detail.json();
    assert.equal(data.minPrice, 30000); assert.equal(data.prices.length, 1);
    assert.equal(data.affiliateLinks.length, 1); assert.equal(data.affiliateLinks[0].manualPrice, 1000);
    assert.equal((await repository.forProduct({ id: "new", aliases: [product.id] })).length, 1);
    const update = async changes => {
      const result = await call(`/affiliates/admin/${saved.id}`, "PUT", { ...valid, ...changes }, "admin");
      assert.equal(result.status, 200); return (await result.json()).link;
    };
    assert.equal((await update({ name: valid.name + " " })).priceUpdatedAt, saved.priceUpdatedAt);
    const cleared = await update({ manualPrice: null });
    assert.equal(cleared.manualPrice, null); assert.equal(cleared.priceUpdatedAt, null);
    await update({ active: false }); assert.deepEqual(await repository.forProduct(product), []);
    await update({ productId: null }); assert.deepEqual(await repository.forProduct(product), []);
    assert.equal((await call("/affiliates/admin/missing", "PUT", valid, "admin")).status, 404);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
