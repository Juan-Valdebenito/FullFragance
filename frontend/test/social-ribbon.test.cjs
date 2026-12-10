/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const loadSource = require("./load-source.cjs");
const component = path.resolve(__dirname, "../src/shared/components/SocialRibbon.tsx");

test("la cinta enlaza a las redes y WhatsApp de forma accesible", () => {
  const { SocialRibbon } = loadSource(component);
  const html = renderToStaticMarkup(React.createElement(SocialRibbon));
  for (const href of ["https://www.instagram.com/fullfragance67/", "https://www.tiktok.com/@fullfragance1", "https://wa.me/56984616551?text=Hola%2C%20vengo%20de%20FullFragance"]) {
    assert.ok(html.includes(`href="${href}" target="_blank" rel="noopener noreferrer"`));
  }
  assert.match(html, /aria-label="Escríbenos por WhatsApp"/);
  assert.match(html, /aria-hidden="true"/);
});

test("la cinta detiene el desplazamiento con movimiento reducido", () => {
  const css = fs.readFileSync(component.replace(".tsx", ".module.css"), "utf8");
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?animation:\s*none/);
  assert.match(css, /\.group\s*\+\s*\.group\s*\{\s*display:\s*none/);
});

test("el ticker repite bloques iguales y mantiene velocidad constante", () => {
  const { SocialRibbon } = loadSource(component);
  const html = renderToStaticMarkup(React.createElement(SocialRibbon));
  assert.equal((html.match(/Síguenos en nuestras redes/g) || []).length, 16);
  const css = fs.readFileSync(component.replace(".tsx", ".module.css"), "utf8");
  assert.match(css, /flex:\s*0 0 480px/);
  assert.match(css, /animation:\s*marquee 80s linear infinite/);
  assert.match(css, /translateX\(-50%\)/);
  assert.match(css, /:hover \.track[\s\S]*?animation-play-state:\s*paused/);
});
