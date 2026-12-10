/* eslint-disable @typescript-eslint/no-require-imports -- Compila el componente React para comprobar el HTML público. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const filename = path.resolve(__dirname, "../src/features/catalog/components/AffiliateLinks.tsx");
const loaded = new Module(filename, module);
loaded.filename = filename;
loaded.paths = Module._nodeModulePaths(path.dirname(filename));
loaded.require = name => name.endsWith(".module.css") ? { default: {} } : require(name);
loaded._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText, filename);
const { AffiliateLinks } = loaded.exports;
const link = { id: "1", name: "Perfume", affiliateUrl: "https://meli.la/AbC123", productId: "p1", manualPrice: null, priceUpdatedAt: null, category: "perfume", active: true };
const render = links => renderToStaticMarkup(React.createElement(AffiliateLinks, { links }));

test("el botón conserva exactamente la URL, el destino y la declaración de afiliado", () => {
  const html = render([link]);
  assert.match(html, /href="https:\/\/meli.la\/AbC123" target="_blank" rel="sponsored noopener noreferrer"/);
  assert.match(html, /Ver en Mercado Libre/);
  assert.match(html, /Ver precio en Mercado Libre/);
  assert.match(html, /Enlace de afiliado/);
  assert.doesNotMatch(html, /Mejor precio|Más barato|actualizado manualmente/);
});
test("un precio manual muestra CLP, fecha y origen manual", () => {
  const html = render([{ ...link, manualPrice: 19990, priceUpdatedAt: "2026-12-09T15:00:00.000Z" }]);
  assert.match(html, /19\.990/);
  assert.match(html, /Precio actualizado manualmente/);
  assert.match(html, /dateTime="2026-12-09T15:00:00.000Z"/);
  assert.doesNotMatch(html, /Ver precio en Mercado Libre/);
});
test("no muestra enlaces inactivos o sin asociar", () => {
  assert.equal(render([]), "");
  assert.equal(render([{ ...link, active: false }, { ...link, productId: null }]), "");
});
