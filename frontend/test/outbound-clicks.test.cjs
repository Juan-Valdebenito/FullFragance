/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const loadSource = require("./load-source.cjs");
const { OutboundLink } = loadSource(path.resolve(__dirname, "../src/shared/analytics/OutboundLink.tsx"));
const event = { store: "silk-online", productId: "silk-123", page: "comparison" };
function anchor() {
  return OutboundLink({ ...event, href: "https://tienda.test/perfume?aff=123", target: "_blank", rel: "noopener noreferrer", children: "Ver" });
}
function setup(t, sendBeacon) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const previousUrl = process.env.NEXT_PUBLIC_API_URL;
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { doNotTrack: "0", sendBeacon } });
  process.env.NEXT_PUBLIC_API_URL = "https://api.example.test/api";
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, "navigator", descriptor);
    else delete globalThis.navigator;
    if (previousUrl === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    else process.env.NEXT_PUBLIC_API_URL = previousUrl;
  });
}

test("clic normal, teclado y clic central envían un beacon sin modificar navegación", async t => {
  const calls = [];
  setup(t, (url, body) => { calls.push({ url, body }); return true; });
  t.mock.method(globalThis, "fetch", () => { throw new Error("No debe usar fetch si se aceptó el beacon"); });
  const link = anchor();
  assert.equal(link.type, "a");
  assert.equal(link.props.href, "https://tienda.test/perfume?aff=123");
  assert.equal(link.props.rel, "noopener noreferrer");
  assert.equal(link.props.target, "_blank");
  const click = { preventDefault: () => assert.fail("No debe cancelar la navegación") };
  assert.equal(link.props.onClick(click), undefined);
  assert.equal(calls.length, 1);
  assert.deepEqual(JSON.parse(await calls[0].body.text()), event);
  assert.equal(calls[0].url, "https://api.example.test/api/analytics/outbound-click");
  assert.equal(calls[0].body.type, "text/plain;charset=utf-8");
  link.props.onAuxClick({ button: 2 });
  assert.equal(calls.length, 1);
  link.props.onAuxClick({ button: 1 });
  assert.equal(calls.length, 2);
  link.props.onClick({ detail: 0, ...click }); // activación con teclado
  assert.equal(calls.length, 3);
});

test("fallback keepalive si el beacon falta, falla o rechaza la cola", async t => {
  for (const sendBeacon of [undefined, () => false, () => { throw new Error("rechazado"); }]) {
    setup(t, sendBeacon);
    const calls = [];
    t.mock.method(globalThis, "fetch", (url, options) => {
      calls.push({ url, options });
      return Promise.reject(new Error("sin conexión"));
    });
    assert.doesNotThrow(() => anchor().props.onClick());
    assert.equal(calls.length, 1);
    assert.equal(calls[0].options.keepalive, true);
    assert.equal(calls[0].options.credentials, "omit");
    assert.equal(calls[0].options.method, "POST");
    assert.deepEqual(JSON.parse(await calls[0].options.body.text()), event);
  }
});

test("respeta Do Not Track", t => {
  setup(t, () => assert.fail("No debe rastrear"));
  navigator.doNotTrack = "1";
  t.mock.method(globalThis, "fetch", () => assert.fail("No debe rastrear"));
  anchor().props.onClick();
});

test("afiliados envían mercadolibre con el perfume visible y la URL literal", async t => {
  const calls = [];
  setup(t, (_url, body) => { calls.push(body); return true; });
  const url = "https://meli.la/AbC123?foo=Bar";
  let link;
  const cache = new Map([[path.resolve(__dirname, "../src/shared/analytics/OutboundLink.tsx"), { exports: {
    OutboundLink: props => {
      const anchor = OutboundLink(props);
      if (props.store === "mercadolibre") link = anchor;
      return anchor;
    },
  } }]]);
  const { ProductDetail } = loadSource(path.resolve(__dirname, "../src/features/catalog/components/ProductDetail.tsx"), cache);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  renderToStaticMarkup(React.createElement(ProductDetail, { productId: "canonical-1", initialResult: {
    product: { id: "canonical-1", name: "Perfume", brand: "Marca", unit: "100 ml" },
    prices: [], history: [],
    affiliateLinks: [{ id: "1", active: true, productId: "alias-1", affiliateUrl: url, manualPrice: null }],
  } }));
  assert.equal(link.props.href, url);
  assert.equal(link.props.rel, "sponsored noopener noreferrer");
  assert.equal(link.props.target, "_blank");
  link.props.onClick();
  assert.deepEqual(JSON.parse(await calls[0].text()), { store: "mercadolibre", productId: "canonical-1", page: "detail" });
});
