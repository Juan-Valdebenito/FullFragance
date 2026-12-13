const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { createRateLimiter, createApiRateLimiter } = require("../src/middleware/rateLimit");
const { corsOptions } = require("../src/middleware/security");

async function serve(t, app) {
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

test("trusted proxy clients have independent buckets; excess requests still get Retry-After", async t => {
  const app = express();
  app.set("trust proxy", 1);
  app.use(createRateLimiter({ windowMs: 60000, max: 2 }));
  app.get("/", (_req, res) => res.send("ok"));
  const url = await serve(t, app);
  const get = ip => fetch(url, { headers: { "X-Forwarded-For": ip } });
  assert.equal((await get("198.51.100.1")).status, 200);
  assert.equal((await get("198.51.100.1")).status, 200);
  const limited = await get("198.51.100.1");
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get("retry-after")) > 0);
  assert.equal((await get("198.51.100.2")).status, 200);
  // A forged leftmost address cannot reset the trusted nearest-hop bucket.
  assert.equal((await get("203.0.113.9, 198.51.100.1")).status, 429);
});

test("untrusted connections cannot rotate the limiter via forwarded headers", async t => {
  const app = express();
  app.use(createRateLimiter({ windowMs: 60000, max: 1 }));
  app.get("/", (_req, res) => res.send("ok"));
  const url = await serve(t, app);
  assert.equal((await fetch(url, { headers: { "X-Forwarded-For": "198.51.100.1" } })).status, 200);
  assert.equal((await fetch(url, { headers: { "X-Forwarded-For": "198.51.100.2" } })).status, 429);
});

test("image traffic does not consume the application data budget", async t => {
  // Load the real app with an image handler that never contacts Ripley.
  const images = require("../src/controllers/imageController");
  const original = images.ripleyImage;
  images.ripleyImage = (_req, res) => res.send("image");
  delete require.cache[require.resolve("../src/app")];
  const app = require("../src/app");
  images.ripleyImage = original;
  const url = await serve(t, app);
  for (let i = 0; i < 12; i++) {
    assert.equal((await fetch(`${url}/api/images/ripley/test`)).status, 200);
  }
  const response = await fetch(`${url}/api/not-a-route`);
  assert.equal(response.headers.get("ratelimit-remaining"), "599");
  assert.ok(corsOptions().exposedHeaders.includes("Retry-After"));
});

test("Render defaults to one trusted hop, with an explicit opt out", () => {
  const { execFileSync } = require("node:child_process");
  const read = trust => execFileSync(process.execPath, ["-e", 'process.stdout.write(JSON.stringify(require("./src/config/env").trustProxy))'], {
    cwd: require("node:path").resolve(__dirname, ".."),
    env: { ...process.env, NODE_ENV: "test", RENDER: "true", TRUST_PROXY: trust },
  }).toString();
  assert.equal(read(undefined), "1");
  assert.equal(read("false"), "false");
});

test("authenticated frontend visitors and background jobs never share the public egress bucket", async t => {
  const secret = "test-only-internal-token".padEnd(48, "x");
  setEnv(t, "API_INTERNAL_TOKEN", secret);
  const app = express();
  app.use(createApiRateLimiter({ windowMs: 60000, max: 2, serverMax: 4 }));
  app.get("/", (_req, res) => res.send("ok"));
  const url = await serve(t, app);
  const get = (ip, token = secret) => fetch(url, { headers: {
    "X-Internal-Token": token,
    ...(ip ? { "X-Internal-Client-IP": ip } : {}),
  } });
  assert.equal((await get("198.51.100.1")).status, 200);
  assert.equal((await get("198.51.100.1")).status, 200);
  assert.equal((await get("198.51.100.1")).status, 429);
  // Same frontend egress, different visitor: independent quota.
  assert.equal((await get("198.51.100.2")).status, 200);
  assert.equal((await get("2001:db8::1")).status, 200);
  for (let i = 0; i < 4; i++) assert.equal((await get()).status, 200);
  assert.equal((await get()).status, 429);
  // Neither authenticated traffic class touched the ordinary client's bucket.
  assert.equal((await fetch(url)).status, 200);
});

test("missing, wrong and unconfigured credentials cannot spoof visitor identity or server quota", async t => {
  const secret = "test-only-internal-token".padEnd(48, "x");
  setEnv(t, "API_INTERNAL_TOKEN", secret);
  const app = express();
  app.use(createApiRateLimiter({ windowMs: 60000, max: 1, serverMax: 10 }));
  app.get("/", (_req, res) => res.send("ok"));
  const url = await serve(t, app);
  assert.equal((await fetch(url, { headers: { "X-Internal-Client-IP": "198.51.100.1" } })).status, 200);
  for (const token of ["wrong", secret.slice(0, -1) + "y", ""]) {
    assert.equal((await fetch(url, { headers: {
      "X-Internal-Token": token, "X-Internal-Client-IP": "198.51.100.2",
    } })).status, 429);
  }
  delete process.env.API_INTERNAL_TOKEN;
  assert.equal((await fetch(url, { headers: {
    "X-Internal-Token": secret, "X-Internal-Client-IP": "198.51.100.3",
  } })).status, 429);
});

function setEnv(t, name, value) {
  const previous = process.env[name];
  process.env[name] = value;
  t.after(() => { if (previous === undefined) delete process.env[name]; else process.env[name] = previous; });
}
