const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { promisify } = require("node:util");
const execFile = promisify(require("node:child_process").execFile);

test("el verificador migra checkpoints de 24 URLs y reanuda sin consultas repetidas", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "verify-avinari-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, "checkpoint.json");
  const mock = path.join(dir, "fetch.cjs");
  const requests = path.join(dir, "requests.jsonl");
  const urls = ["https://avinari.cl/products/guardado", "https://avinari.cl/products/nuevo"];
  const product = { sku: "guardado", available: false, url: urls[0] };
  await fs.writeFile(file, JSON.stringify({
    version: 1, urls, results: { [urls[0]]: { product } },
    batches: [{ products: [product] }], retryAfterUntil: Date.now() - 1000,
  }));
  await fs.writeFile(mock, `global.fetch = async (url, options) => {
    const catalog = JSON.parse(options.body).params.arguments.catalog;
    require('fs').appendFileSync(${JSON.stringify(requests)}, JSON.stringify(catalog) + '\\n');
    return new Response(JSON.stringify({ result: { structuredContent: {
      products: [{ id: 'gid://shopify/Product/2', title: 'Lattafa Nuevo EDP 100ml',
        handle: 'nuevo', url: ${JSON.stringify(urls[1])},
        categories: [{ taxonomy: 'shopify', value: 'gid://shopify/TaxonomyCategory/hb-3-2-8-3' }],
        variants: [{ sku: 'nuevo', price: { amount: 1000 }, availability: { available: true } }] }],
      pagination: { has_next_page: false }
    } } }));
  };`);
  const args = ["--require", mock, path.resolve(__dirname, "../scripts/verify-avinari.js"), "--count-only", file];
  const options = { env: { ...process.env, AVINARI_MIN_DELAY_MS: "0", AVINARI_MAX_DELAY_MS: "0" } };
  await execFile(process.execPath, args, options);
  let checkpoint = JSON.parse(await fs.readFile(file, "utf8"));
  assert.equal(checkpoint.version, 2);
  assert.equal(checkpoint.batches.length, 1);
  assert.equal(checkpoint.summary.kept, 2);
  assert.equal(checkpoint.summary.unavailable, 1);
  assert.equal(checkpoint.summary.scanned, 2);
  const calls = (await fs.readFile(requests, "utf8")).trim().split("\n").map(JSON.parse);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].query, "handle:nuevo");
  await execFile(process.execPath, args, options);
  checkpoint = JSON.parse(await fs.readFile(file, "utf8"));
  assert.equal(checkpoint.summary.kept, 2);
  assert.equal((await fs.readFile(requests, "utf8")).trim().split("\n").length, 1);
});
