const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");

// Ejecuta el respaldo real, con archivos y conexión aislados de cualquier BD.
const now = Date.now();
const ago = days => new Date(now - days * 86400000).toISOString();
let saved = { outboundClicks: [
  { store_id: "mercadolibre", product_id: "perfume-1", page: "detail", occurred_at: ago(1) },
  { store_id: "silk-cl", product_id: "perfume-1", page: "comparison", occurred_at: ago(6) },
  { store_id: "mercadolibre", product_id: "perfume-2", page: "detail", occurred_at: ago(8) },
  { store_id: "ripley-cl", product_id: "perfume-2", page: "detail", occurred_at: ago(29) },
  { store_id: "ripley-cl", product_id: "perfume-2", page: "detail", occurred_at: ago(31) },
  { store_id: "ripley-cl", product_id: "perfume-2", page: "detail", occurred_at: ago(-1) },
] };
const filename = path.resolve(__dirname, "../src/data/pgDatabase.js");
const loaded = new Module(filename, module);
loaded.filename = filename;
loaded.paths = Module._nodeModulePaths(path.dirname(filename));
loaded.require = name => {
  if (name === "pg") return { Pool: class { on() {} async connect() { throw new Error("PG aislado para pruebas"); } } };
  if (name === "fs") return { existsSync: () => true, readFileSync: () => JSON.stringify(saved), writeFileSync: (_file, data) => { saved = JSON.parse(data); } };
  if (name === "../config/env") return {};
  return require(name);
};
loaded._compile(fs.readFileSync(filename, "utf8"), filename);
const db = require("../src/data/pgDatabase");
db.query = loaded.exports.query;
const analytics = require("../src/models/analyticsRepository");
const app = require("../src/app");

async function withServer(fn) {
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  try { await fn(`http://127.0.0.1:${server.address().port}/api/analytics`); }
  finally { await new Promise(resolve => server.close(resolve)); }
}
const post = (base, body, type = "text/plain;charset=UTF-8") => fetch(`${base}/outbound-click`, {
  method: "POST", headers: { "Content-Type": type }, body: JSON.stringify(body),
});

test("agrega 7/30 días y afiliados por tienda y perfume en el respaldo real", async () => {
  const before = process.env.NODE_ENV;
  process.env.NODE_ENV = "test";
  try { await loaded.exports.initDatabase(); }
  finally { if (before === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = before; }
  const metrics = await analytics.getDashboardMetrics();
  assert.equal(metrics.outboundClicks.last7Days.total, 2);
  assert.equal(metrics.outboundClicks.last7Days.mercadolibre, 1);
  assert.equal(metrics.outboundClicks.last30Days.total, 4);
  assert.equal(metrics.outboundClicks.last30Days.mercadolibre, 2);
  assert.deepEqual(metrics.outboundClicks.last7Days.byProduct, [{ productId: "perfume-1", clicks: 2, mercadolibre: 1 }]);
  assert.equal(metrics.views.last7Days, 0, "los clics no cuentan como visitas");
});

test("acepta beacon y JSON, normaliza tienda y guarda sólo campos permitidos", async () => {
  await withServer(async base => {
    const body = { store: "silk-online", productId: "perfume-1", page: "comparison", ip: "1.2.3.4", email: "no@guardar.cl", timestamp: "2000-01-01", sessionId: "no guardar" };
    for (const type of ["text/plain;charset=UTF-8", "application/json"]) assert.equal((await post(base, body, type)).status, 204);
    const event = saved.outboundClicks.at(-1);
    assert.deepEqual(Object.keys(event).sort(), ["occurred_at", "page", "product_id", "store_id"]);
    assert.equal(event.store_id, "silk-cl");
    assert.equal(event.product_id, "perfume-1");
    assert.equal(event.page, "comparison");
    assert.ok(new Date(event.occurred_at).getTime() >= now);
    const metrics = await analytics.getDashboardMetrics();
    assert.equal(metrics.outboundClicks.last7Days.total, 4, "un clic invalida el caché");
    assert.equal((await post(base, { store: "mercadolibre", productId: "perfume-1", page: "detail" })).status, 204);
  });
});

test("valida tiendas, identidad y contexto, y mantiene métricas privadas", async () => {
  const before = saved.outboundClicks.length;
  await withServer(async base => {
    const valid = { store: "silk-cl", productId: "perfume-1", page: "listing" };
    for (const invalid of [
      {}, { ...valid, store: "evil" }, { ...valid, store: {} }, { ...valid, productId: "a/b" },
      { ...valid, productId: "x".repeat(256) }, { ...valid, productId: 12 },
      { ...valid, page: "https://external.test/?email=persona" }, { ...valid, page: "" },
    ]) assert.equal((await post(base, invalid)).status, 400);
    const malformed = await fetch(`${base}/outbound-click`, { method: "POST", headers: { "Content-Type": "text/plain" }, body: "{invalido" });
    assert.equal(malformed.status, 400);
    assert.equal((await fetch(`${base}/metrics`)).status, 401);
  });
  assert.equal(saved.outboundClicks.length, before);
});

test("el endpoint público aplica el límite de analytics", async () => {
  await withServer(async base => {
    let response;
    for (let i = 0; i < 61; i++) {
      response = await post(base, { store: "ripley-cl", productId: "perfume-1", page: "detail" });
      if (response.status === 429) break;
    }
    assert.equal(response.status, 429);
    assert.equal(response.headers.get("ratelimit-limit"), "60");
    assert.ok(response.headers.get("retry-after"));
  });
});
