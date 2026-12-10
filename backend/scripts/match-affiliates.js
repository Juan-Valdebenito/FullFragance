// Sólo lee un snapshot JSON proporcionado explícitamente; no abre la DB ni URLs.
// node scripts/match-affiliates.js /tmp/catalog-products.json
const fs = require("node:fs");
const path = require("node:path");
const { categoryOf, matchEntry, indexProducts } = require("../src/models/affiliateMatcher");
const root = path.join(__dirname, "../src/data/affiliates");
const snapshot = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const products = Array.isArray(snapshot) ? snapshot : snapshot.products;
if (!Array.isArray(products)) throw new Error("El snapshot debe contener products[] o ser un arreglo.");
const source = fs.readFileSync(path.join(root, "mercado-libre-source.txt"), "utf8");
const entries = [];
const missing = [];
for (const line of source.split(/\r?\n/)) {
  if (!line.includes(" — ")) continue;
  const [name, url] = line.split(" — ");
  if (url.startsWith("MISSING")) { missing.push(name); continue; }
  if (!/^https:\/\/meli\.la\/[a-zA-Z0-9]+$/.test(url)) throw new Error(`URL inválida: ${name}`);
  entries.push({ id: url.split("/").at(-1), name, affiliateUrl: url, productId: null,
    manualPrice: null, priceUpdatedAt: null, category: categoryOf(name), active: true });
}
const index = indexProducts(products);
const report = entries.map(entry => ({ id: entry.id, ...matchEntry(entry, index) }));
const counts = Object.fromEntries(["matched", "ambiguous", "unmatched"].map(status => [status, report.filter(row => row.status === status).length]));
const existingPath = path.join(root, "mercado-libre.json");
// Regenerar el reporte no pisa la semilla: los IDs desplegados son persistentes.
// Primera generación explícita crea la semilla; cambios posteriores se revisan a mano.
if (!fs.existsSync(existingPath)) {
  fs.writeFileSync(existingPath, JSON.stringify(entries.map((entry, index) => ({ ...entry, productId: report[index].productId })), null, 2) + "\n");
}
const output = { generatedAt: new Date().toISOString(), catalogProducts: products.length, counts, missing, entries: report };
fs.writeFileSync(path.join(root, "match-report.json"), JSON.stringify(output, null, 2) + "\n");
console.log(JSON.stringify({ ...counts, missing: missing.length }));
