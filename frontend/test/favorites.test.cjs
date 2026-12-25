/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const load = require("./load-source.cjs");
const source = path.resolve(__dirname, "../src/shared/favorites/guestFavorites.ts");

function browser(t, initial = null) {
  let raw = initial;
  const events = new Set();
  const before = global.window;
  const localStorage = { getItem: () => raw, setItem: (_key, value) => { raw = value; } };
  global.window = { localStorage, addEventListener: (_name, cb) => events.add(cb), removeEventListener: (_name, cb) => events.delete(cb) };
  t.after(() => { if (before === undefined) delete global.window; else global.window = before; });
  return { localStorage, external: (value, key) => { raw = value; events.forEach(cb => cb({ key })); }, events };
}

test("SSR snapshot stays empty and stable even after a browser snapshot exists", t => {
  const { getGuestFavorites, getServerFavorites } = load(source);
  assert.deepEqual(getGuestFavorites(), []);
  browser(t, '["p1"]');
  assert.deepEqual(getGuestFavorites(), ["p1"]);
  assert.deepEqual(getServerFavorites(), []);
  assert.strictEqual(getServerFavorites(), getServerFavorites());
});

test("normalizes malformed values, duplicates, empty IDs and invalid entries", t => {
  const env = browser(t, '["p1",null,4,"", "  ","p1","p2"]');
  const store = load(source);
  assert.deepEqual(store.getGuestFavorites(), ["p1", "p2"]);
  assert.strictEqual(store.getGuestFavorites(), store.getGuestFavorites());
  for (const value of ['{', '{}', 'null']) {
    env.external(value, store.STORAGE_KEY);
    assert.deepEqual(store.getGuestFavorites(), []);
  }
});

test("toggles preserve other IDs, remove aliases, and survive reload", t => {
  browser(t, '["old-id","p2"]');
  const store = load(source);
  assert.deepEqual(store.toggleGuestFavorite("new-id", ["old-id"]), ["p2"]);
  assert.deepEqual(store.toggleGuestFavorite("new-id"), ["p2", "new-id"]);
  assert.deepEqual(load(source).getGuestFavorites(), ["p2", "new-id"]);
  store.removeGuestFavorites(["p2"]);
  assert.deepEqual(store.getGuestFavorites(), ["new-id"]);
});

test("blocked reads and failed writes retain toggles in memory", t => {
  const env = browser(t);
  const store = load(source);
  store.getGuestFavorites();
  env.localStorage.setItem = () => { throw new Error("quota"); };
  store.toggleGuestFavorite("p1");
  assert.deepEqual(store.getGuestFavorites(), ["p1"]);
  env.localStorage.getItem = () => { throw new Error("disabled"); };
  assert.deepEqual(store.toggleGuestFavorite("p2"), ["p1", "p2"]);
  assert.deepEqual(store.toggleGuestFavorite("p1"), ["p2"]);
});

test("subscriptions update in this tab, across tabs, on clear, and unsubscribe", t => {
  const env = browser(t);
  const store = load(source);
  let calls = 0;
  const unsubscribe = store.subscribeGuestFavorites(() => calls++);
  store.toggleGuestFavorite("p1");
  assert.equal(calls, 1);
  env.external('["p2"]', store.STORAGE_KEY);
  assert.deepEqual(store.getGuestFavorites(), ["p2"]);
  assert.equal(calls, 2);
  env.external(null, null);
  assert.deepEqual(store.getGuestFavorites(), []);
  assert.equal(calls, 3);
  env.external(null, "other-key");
  assert.equal(calls, 3);
  unsubscribe();
  assert.equal(env.events.size, 0);
  store.toggleGuestFavorite("p3");
  assert.equal(calls, 3);
});

const user = { id: "u1", favorites: ["account-only", "old-alias"] };
function mergeModules() {
  const cache = new Map();
  return { store: load(source, cache), ...load(path.resolve(__dirname, "../src/shared/favorites/mergeFavorites.ts"), cache) };
}
test("login merges missing IDs once, respects aliases and drops missing products", async t => {
  browser(t, '["canonical","new","removed"]');
  const { store, mergeGuestFavorites } = mergeModules();
  const toggled = [];
  const api = {
    comparisonsByIds: async ids => {
      assert.deepEqual(ids, ["canonical", "new", "removed"]);
      return [{ product: { id: "canonical", aliases: ["old-alias"] } }, { product: { id: "new" } }];
    },
    toggleFavorite: async id => { toggled.push(id); return { favorites: [...user.favorites, id] }; },
  };
  const merged = await mergeGuestFavorites(user, api);
  assert.deepEqual(merged.favorites, ["account-only", "old-alias", "new"]);
  assert.deepEqual(toggled, ["new"]);
  assert.deepEqual(store.getGuestFavorites(), []);
  await mergeGuestFavorites(merged, api);
  assert.deepEqual(toggled, ["new"]);
});

test("a failed merge preserves local favorites and successful IDs are not retried", async t => {
  browser(t, '["a","b"]');
  const { store, mergeGuestFavorites } = mergeModules();
  const merged = await mergeGuestFavorites(user, {
    comparisonsByIds: async () => [{ product: { id: "a" } }, { product: { id: "b" } }],
    toggleFavorite: async id => { if (id === "b") throw new Error("offline"); return { favorites: [...user.favorites, id] }; },
  });
  assert.deepEqual(merged.favorites, [...user.favorites, "a"]);
  assert.deepEqual(store.getGuestFavorites(), ["b"]);
  await assert.rejects(mergeGuestFavorites(merged, { comparisonsByIds: async () => { throw new Error("offline"); } }));
  assert.deepEqual(store.getGuestFavorites(), ["b"]);
});

test("nested session providers share one merge instead of toggling twice", async t => {
  browser(t, '["new"]');
  const { mergeGuestFavorites } = mergeModules();
  let calls = 0;
  const api = {
    comparisonsByIds: async () => [{ product: { id: "new" } }],
    toggleFavorite: async () => { calls++; return { favorites: [...user.favorites, "new"] }; },
  };
  const first = mergeGuestFavorites(user, api);
  const second = mergeGuestFavorites(user, api);
  assert.strictEqual(first, second);
  await Promise.all([first, second]);
  assert.equal(calls, 1);
});

test("favorites API batches over 200 IDs, deduplicates and does not request an empty list", async t => {
  const requests = [];
  t.mock.method(global, "fetch", async url => {
    requests.push(url);
    return Response.json({ comparison: new URL(url).searchParams.get("ids").split(",").map(id => ({ product: { id } })) });
  });
  const { api } = load(path.resolve(__dirname, "../src/shared/api/client.ts"));
  assert.deepEqual(await api.comparisonsByIds([]), []);
  const ids = Array.from({ length: 405 }, (_, i) => `p${i}`);
  const result = await api.comparisonsByIds([...ids, "p1"]);
  assert.equal(result.length, 405);
  assert.deepEqual(requests.map(url => new URL(url).searchParams.get("ids").split(",").length), [200,200,5]);
});
