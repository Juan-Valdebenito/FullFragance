const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

// Replace the database layer with doubles before loading the repository: the
// tests count how many times each store is downloaded without touching Postgres.
function stubModule(relativePath, exports) {
  const file = require.resolve(path.join(__dirname, "..", relativePath));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
}

process.env.CATALOG_REVALIDATE_MS = "50";

const downloads = [];
let fingerprintCalls = 0;
let fingerprints = new Map();
let gate = null; // when set, store downloads wait for it
const rowsBySource = new Map();

function product(source, sku, name, price) {
  return { source, sku, brand: "Marca", name, price, presentation: "100 ml", imageUrl: null, available: true, url: `https://example.com/${sku}`, description: null, raw: {} };
}

stubModule("src/data/pgDatabase", { query: async () => ({ rows: [] }) });
stubModule("src/data/catalogDatabase", {
  listCatalogProducts: async (source) => {
    downloads.push(source);
    // Snapshot at query time, like a real SELECT.
    const rows = (rowsBySource.get(source) || []).map((row) => ({ ...row }));
    if (gate) await gate;
    return rows;
  },
  listCatalogFingerprints: async () => {
    fingerprintCalls += 1;
    return new Map(fingerprints);
  },
  readCatalogSnapshot: async (source, fingerprint) => {
    const saved = snapshots.get(source);
    return saved && saved.fingerprint === fingerprint ? saved.rows.map((row) => ({ ...row })) : null;
  },
  writeCatalogSnapshot: async (source, fingerprint, rows) => {
    snapshots.set(source, { fingerprint, rows: rows.map((row) => ({ ...row })) });
  },
});
const snapshots = new Map();

const repository = require("../src/models/catalogRepository");

const tick = () => new Promise((resolve) => setImmediate(resolve));

function reset() {
  repository.invalidateCatalogCache();
  snapshots.clear();
  fingerprints = new Map();
  downloads.length = 0;
  fingerprintCalls = 0;
  gate = null;
}

rowsBySource.set("paris-cl", [product("paris-cl", "P1", "Perfume Uno Eau de Parfum", 10000)]);
rowsBySource.set("silk-cl", [product("silk-cl", "S1", "Perfume Dos Eau de Toilette", 20000)]);

test("concurrent requests share a single rebuild", async () => {
  reset();
  let release;
  gate = new Promise((resolve) => { release = resolve; });
  const requests = Array.from({ length: 8 }, () => repository.getProducts());
  await tick();
  release();
  const results = await Promise.all(requests);
  assert.equal(downloads.length, repository.CATALOG_SOURCES.length, "each store is downloaded once");
  assert.ok(results.every((result) => result === results[0]), "every request gets the same array");
  assert.equal(fingerprintCalls, 1);
  // Served from memory afterwards.
  assert.equal(await repository.getProducts(), results[0]);
  assert.equal(downloads.length, repository.CATALOG_SOURCES.length);
});

test("invalidating one store only downloads that store again", async () => {
  reset();
  const before = await repository.getProducts();
  downloads.length = 0;
  rowsBySource.set("paris-cl", [product("paris-cl", "P1", "Perfume Uno Eau de Parfum", 8000)]);
  repository.invalidateCatalogCache("paris-cl");
  const after = await repository.getProducts();
  assert.deepEqual(downloads, ["paris-cl"]);
  assert.notEqual(after, before);
  const paris = after.find((item) => item.offers?.some((offer) => offer.source === "paris-cl"));
  assert.equal(paris.basePrice, 8000);
  assert.ok(after.some((item) => item.offers?.some((offer) => offer.source === "silk-cl")), "other stores are kept");
});

test("a rebuild started before an invalidation does not overwrite newer data", async () => {
  reset();
  rowsBySource.set("paris-cl", [product("paris-cl", "P1", "Perfume Uno Eau de Parfum", 10000)]);
  let release;
  gate = new Promise((resolve) => { release = resolve; });
  const stale = repository.getProducts();
  await tick();
  rowsBySource.set("paris-cl", [product("paris-cl", "P1", "Perfume Uno Eau de Parfum", 7000)]);
  repository.invalidateCatalogCache("paris-cl");
  const fresh = repository.getProducts();
  release();
  gate = null;
  const [staleResult, freshResult] = await Promise.all([stale, fresh]);
  const priceOf = (list) => list.find((item) => item.offers?.some((offer) => offer.source === "paris-cl")).basePrice;
  assert.equal(priceOf(staleResult), 10000);
  assert.equal(priceOf(freshResult), 7000);
  assert.equal(await repository.getProducts(), freshResult, "the cached catalog is the newer one");
});

test("background revalidation reloads only stores changed by another process", async () => {
  reset();
  fingerprints = new Map([["paris-cl", "1|a"], ["silk-cl", "1|a"]]);
  await repository.getProducts();
  downloads.length = 0;
  await new Promise((resolve) => setTimeout(resolve, 60));
  fingerprints = new Map([["paris-cl", "1|b"], ["silk-cl", "1|a"]]);
  await repository.getProducts(); // still served from memory, triggers the check
  await tick();
  await tick();
  await repository.getProducts();
  assert.deepEqual(downloads, ["paris-cl"]);
});

test("a failed download is not cached", async () => {
  reset();
  const original = require("../src/data/catalogDatabase").listCatalogProducts;
  let fail = true;
  require("../src/data/catalogDatabase").listCatalogProducts = async (source) => {
    if (fail && source === "silk-cl") throw new Error("conexion perdida");
    return original(source);
  };
  try {
    await assert.rejects(repository.getProducts(), /conexion perdida/);
    fail = false;
    const products = await repository.getProducts();
    assert.ok(products.some((item) => item.offers?.some((offer) => offer.source === "silk-cl")));
  } finally {
    require("../src/data/catalogDatabase").listCatalogProducts = original;
  }
});

test("a cold start reads the compressed snapshot instead of the rows when the fingerprint matches", async () => {
  reset();
  fingerprints = new Map([["paris-cl", "1|a"], ["silk-cl", "1|a"]]);
  const first = await repository.getProducts();
  assert.deepEqual(downloads.sort(), [...repository.CATALOG_SOURCES].sort(), "first load downloads the rows");
  assert.deepEqual([...snapshots.keys()].sort(), ["paris-cl", "silk-cl"], "and leaves snapshots for stores with data");

  // Simulated restart: memory is empty, the database did not change.
  repository.invalidateCatalogCache();
  downloads.length = 0;
  const second = await repository.getProducts();
  assert.deepEqual(downloads.filter((source) => snapshots.has(source)), [], "stores with a valid snapshot are not downloaded");
  assert.deepEqual(JSON.parse(JSON.stringify(second)), JSON.parse(JSON.stringify(first)));

  // A store that changed since the snapshot is downloaded again.
  repository.invalidateCatalogCache();
  downloads.length = 0;
  fingerprints = new Map([["paris-cl", "1|b"], ["silk-cl", "1|a"]]);
  await repository.getProducts();
  assert.ok(downloads.includes("paris-cl"));
  assert.ok(!downloads.includes("silk-cl"));
});
