const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");

// Base de datos simulada: sólo la tabla app_metadata.
const db = require("../src/data/pgDatabase");
const metadata = new Map();
db.query = async (sql, values = []) => {
  if (sql.includes("FROM app_metadata WHERE key = $1")) {
    return { rows: metadata.has(values[0]) ? [{ value: metadata.get(values[0]) }] : [] };
  }
  if (sql.startsWith("INSERT INTO app_metadata")) {
    metadata.set(values[0], values[1]);
    return { rows: [], rowCount: 1 };
  }
  return { rows: [], rowCount: 0 };
};

const app = require("../src/app");
const controller = require("../src/controllers/seasonController");

const response = () => ({
  status(code) { this.code = code; return this; },
  json(data) { this.data = data; return this; },
  set() { return this; },
});
const fail = error => { throw error; };

test("sin configuración guardada la temporada es automática", async () => {
  metadata.clear();
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/season`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.season.mode, "auto");
    assert.equal(body.season.theme, "none");
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test("cambiar la temporada exige sesión de administrador", async () => {
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/season/admin`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "manual", theme: "navidad" }),
    });
    assert.equal(res.status, 401);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test("el administrador fija una plantilla y se rechazan valores inválidos", async () => {
  metadata.clear();
  const saved = response();
  await controller.update({ body: { mode: "manual", theme: "fiestas-patrias" } }, saved, fail);
  assert.equal(saved.data.season.theme, "fiestas-patrias");

  const read = response();
  await controller.getPublic({}, read, fail);
  assert.equal(read.data.season.mode, "manual");
  assert.equal(read.data.season.theme, "fiestas-patrias");

  const badTheme = response();
  await controller.update({ body: { mode: "manual", theme: "carnaval-de-rio" } }, badTheme, fail);
  assert.equal(badTheme.code, 400);

  const badMode = response();
  await controller.update({ body: { mode: "siempre", theme: "navidad" } }, badMode, fail);
  assert.equal(badMode.code, 400);
});
