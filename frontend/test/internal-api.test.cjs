/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const Module = require("node:module");
const load = require("./load-source.cjs");
const source = file => path.resolve(__dirname, "../src/shared/api", file);

test("only server requests attach the private token, including background fetches", async t => {
  setEnv(t, "API_INTERNAL_TOKEN", "test-private-internal-token".padEnd(48, "x"));
  const requests = [];
  t.mock.method(global, "fetch", async (_url, init) => {
    requests.push(init);
    return Response.json({ total: 1 });
  });
  const { api } = load(source("client.ts"));
  await api.catalogStats();
  assert.equal(requests[0].headers.get("X-Internal-Token"), process.env.API_INTERNAL_TOKEN);
  assert.equal(requests[0].redirect, "error", "credentials must not follow upstream redirects");
  const before = global.window;
  global.window = { location: { protocol: "http:", hostname: "localhost" } };
  t.after(() => { if (before === undefined) delete global.window; else global.window = before; });
  await api.searchCatalog(new URLSearchParams());
  assert.equal(requests[1].headers.has("X-Internal-Token"), false);
});

test("forwarding uses only the Netlify platform IP and never copies incoming internal credentials", t => {
  const original = Module._load;
  t.mock.method(Module, "_load", function (name, ...args) {
    return name === "server-only" ? {} : original.call(this, name, ...args);
  });
  setEnv(t, "API_INTERNAL_TOKEN", "test-private-internal-token".padEnd(48, "x"));
  setEnv(t, "NETLIFY", "true");
  const { internalHeaders } = load(source("internalHeaders.ts"));
  const incoming = new Headers({
    "x-nf-client-connection-ip": "198.51.100.9",
    "x-forwarded-for": "203.0.113.99, 203.0.113.1",
    "x-internal-client-ip": "203.0.113.99",
    "x-internal-token": "attacker",
  });
  const outgoing = internalHeaders(incoming);
  assert.equal(outgoing.get("X-Internal-Client-IP"), "198.51.100.9");
  assert.equal(outgoing.get("X-Internal-Token"), process.env.API_INTERNAL_TOKEN);
  incoming.set("x-nf-client-connection-ip", "198.51.100.9, 203.0.113.1");
  assert.equal(internalHeaders(incoming).has("X-Internal-Client-IP"), false);
  incoming.set("x-nf-client-connection-ip", "198.51.100.9");
  process.env.NETLIFY = "false";
  assert.equal(internalHeaders(incoming).has("X-Internal-Client-IP"), false);
  delete process.env.API_INTERNAL_TOKEN;
  assert.equal([...internalHeaders(incoming)].length, 0);
});

test("forwarding on Cloudflare uses only cf-connecting-ip", t => {
  const original = Module._load;
  t.mock.method(Module, "_load", function (name, ...args) {
    return name === "server-only" ? {} : original.call(this, name, ...args);
  });
  setEnv(t, "API_INTERNAL_TOKEN", "test-private-internal-token".padEnd(48, "x"));
  setEnv(t, "NETLIFY", "false");
  setEnv(t, "DEPLOY_PLATFORM", "cloudflare");
  const { internalHeaders } = load(source("internalHeaders.ts"));
  const incoming = new Headers({
    "cf-connecting-ip": "2001:db8::7",
    "x-nf-client-connection-ip": "203.0.113.50",
    "x-forwarded-for": "203.0.113.99",
    "x-internal-client-ip": "203.0.113.99",
  });
  assert.equal(internalHeaders(incoming).get("X-Internal-Client-IP"), "2001:db8::7");
  incoming.set("cf-connecting-ip", "not-an-ip");
  assert.equal(internalHeaders(incoming).has("X-Internal-Client-IP"), false);
  incoming.set("cf-connecting-ip", "198.51.100.9");
  process.env.DEPLOY_PLATFORM = "other";
  assert.equal(internalHeaders(incoming).has("X-Internal-Client-IP"), false);
});

function setEnv(t, name, value) {
  const previous = process.env[name];
  process.env[name] = value;
  t.after(() => { if (previous === undefined) delete process.env[name]; else process.env[name] = previous; });
}
