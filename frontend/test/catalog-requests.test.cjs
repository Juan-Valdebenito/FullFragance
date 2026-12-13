/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const Module = require("node:module");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const load = require("./load-source.cjs");
const source = name => path.resolve(__dirname, "../src", name);

test("catalog hydration and server use the same bounded request including all filters", () => {
  const { catalogRequest } = load(source("features/catalog/domain/catalogRequest.ts"));
  const params = catalogRequest(new URLSearchParams("comparison=all&page=3&brand=Lattafa&size=100&sort=price&pageSize=9999"));
  assert.equal(params.get("pageSize"), "12");
  assert.equal(params.get("page"), "3");
  assert.equal(params.get("comparison"), "all");
  assert.equal(params.get("size"), "100");
  assert.equal(params.get("brand"), "Lattafa");
  assert.equal(catalogRequest(new URLSearchParams()).get("comparison"), "multiple");
  assert.equal(catalogRequest(new URLSearchParams("q=yara")).get("comparison"), "all");
});

test("a catalog view never speculatively fetches menu, footer or card destinations", t => {
  const links = [];
  const original = Module._load;
  t.mock.method(Module, "_load", function (name, ...args) {
    if (name === "next/link") return { default: function Link({ href, prefetch, children }) {
      links.push({ href, prefetch });
      return React.createElement("a", { href }, children);
    } };
    if (name === "next/navigation") return {
      usePathname: () => "/dashboard",
      useSearchParams: () => new URLSearchParams(),
    };
    return original.call(this, name, ...args);
  });
  const { HeaderNav } = load(source("shared/components/HeaderNav.tsx"));
  const { Footer } = load(source("shared/components/Footer.tsx"));
  const { CatalogCard } = load(source("features/catalog/components/CatalogCard.tsx"));
  const item = { product: { id: "test", name: "Yara", brand: "Lattafa" }, prices: [] };
  renderToStaticMarkup(React.createElement(React.Fragment, null,
    React.createElement(HeaderNav, { active: "catalog", summaries: [] }),
    ...Array.from({ length: 12 }, (_, i) => React.createElement(CatalogCard, { key: i, item: { ...item, product: { ...item.product, id: `test-${i}` } } })),
    React.createElement(Footer),
  ));
  assert.ok(links.some(link => link.href.startsWith("/perfumes/")));
  assert.ok(links.some(link => link.href.startsWith("/dashboard")));
  for (const link of links) assert.equal(link.prefetch, false, `unexpected prefetch: ${link.href}`);
});

test("hydration reuses SSR; a missing SSR response makes exactly one catalog request", async t => {
  const original = Module._load;
  let effects = [];
  let timers = [];
  const requests = [];
  t.mock.method(Module, "_load", function (name, ...args) {
    if (name === "react") return { ...React,
      useContext: () => null,
      useCallback: fn => fn,
      useMemo: fn => fn(),
      useState: value => [typeof value === "function" ? value() : value, () => {}],
      useRef: value => ({ current: value }),
      useEffect: fn => effects.push(fn),
      useSyncExternalStore: () => true,
    };
    if (name === "next/navigation") return {
      usePathname: () => "/dashboard",
      useSearchParams: () => new URLSearchParams("comparison=all"),
    };
    return original.call(this, name, ...args);
  });
  const previousWindow = global.window;
  global.window = { setTimeout: fn => timers.push(fn), clearTimeout: () => {} };
  t.after(() => { global.window = previousWindow; });
  const cache = new Map([[source("shared/api/client.ts"), { exports: {
    api: { searchCatalog: async params => { requests.push(params.toString()); return {}; } },
    ApiError: class extends Error {},
  } }]]);
  const { CatalogExplorer } = load(source("features/catalog/components/CatalogExplorer.tsx"), cache);
  CatalogExplorer({ initialResult: { facets: { brands: [], stores: [], categories: [] }, items: [] }, initialSearchKey: "comparison=all&pageSize=12" });
  const cleanups = effects.map(fn => fn());
  for (const fn of timers) await fn();
  assert.equal(requests.length, 0, "hydration must not duplicate SSR");
  for (const cleanup of cleanups) cleanup?.();
  effects = [];
  timers = [];
  CatalogExplorer({ initialResult: null });
  effects.forEach(fn => fn());
  for (const fn of timers) await fn();
  assert.deepEqual(requests, ["comparison=all&pageSize=12"]);
});
