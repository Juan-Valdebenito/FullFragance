/**
 * Verificación real, sólo lectura: no importa módulos de base de datos.
 * Uso: node scripts/verify-avinari.js --count-only /tmp/avinari-checkpoint.json
 * Repetir el comando reanuda el mismo snapshot desde la última ficha completa.
 */
const fs = require("fs/promises");
const path = require("path");
const { getCatalogProductUrls, scrapeDirectCatalogPage } = require("../src/services/avinariScraper");

async function main() {
  const args = process.argv.slice(2).filter((arg) => arg !== "--count-only");
  if (args.length > 1 || args.some((arg) => arg.startsWith("--"))) throw new Error("Uso: verify-avinari.js [--count-only] [checkpoint.json]");
  const file = path.resolve(args[0] || "/tmp/avinari-checkpoint.json");
  let checkpoint;
  try {
    checkpoint = JSON.parse(await fs.readFile(file, "utf8"));
    if (![1, 2].includes(checkpoint.version) || (checkpoint.urls !== null && !Array.isArray(checkpoint.urls)) || !Array.isArray(checkpoint.batches)) {
      throw new Error("Checkpoint de Avinari inválido.");
    }
    if (checkpoint.version === 1) {
      // Los lotes antiguos tenían 24 URLs. Reagrupar sin perder las fichas
      // resueltas ni la fecha Retry-After guardada por el scraper anterior.
      checkpoint.version = 2;
      checkpoint.batches = [];
      delete checkpoint.summary;
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    checkpoint = { version: 2, startedAt: new Date().toISOString(), urls: null, batches: [] };
  }
  const save = async () => {
    await fs.writeFile(`${file}.tmp`, JSON.stringify(checkpoint, null, 2));
    await fs.rename(`${file}.tmp`, file);
  };
  checkpoint.results ||= {};
  const results = new Map(Object.entries(checkpoint.results));
  await save();
  const backoff = (checkpoint.retryAfterUntil || 0) - Date.now();
  if (backoff > 0) {
    console.log(`[avinari] Checkpoint: respeta Retry-After hasta ${new Date(checkpoint.retryAfterUntil).toISOString()}.`);
    await new Promise((resolve) => setTimeout(resolve, backoff));
  }
  const onRateLimit = async (until) => {
    checkpoint.retryAfterUntil = until;
    await save();
  };
  if (!checkpoint.urls) {
    checkpoint.urls = await getCatalogProductUrls({ onRateLimit });
    await save();
  }
  const totalPages = Math.ceil(checkpoint.urls.length / 250);
  for (let page = checkpoint.batches.length + 1; page <= totalPages; page += 1) {
    try {
      const result = await scrapeDirectCatalogPage(page, {
        urls: checkpoint.urls,
        results,
        onRateLimit,
        resumeAfter: checkpoint.retryAfterUntil || 0,
        onProduct: async (url, result) => {
          checkpoint.results[url] = result;
          await save();
        },
      });
      checkpoint.batches.push(result);
      checkpoint.lastError = null;
      await save();
      console.log(JSON.stringify({ page, totalPages, scanned: result.scanned, kept: result.products.length, discarded: result.discarded }));
    } catch (error) {
      checkpoint.lastError = { page, message: error.message, at: new Date().toISOString() };
      await save();
      throw error;
    }
  }
  const products = checkpoint.batches.flatMap((batch) => batch.products);
  const discarded = checkpoint.batches.flatMap((batch) => batch.discardedProducts);
  checkpoint.summary = {
    totalSitemapUrls: checkpoint.urls.length,
    scanned: checkpoint.batches.reduce((sum, batch) => sum + batch.scanned, 0),
    kept: products.length,
    uniqueSkus: new Set(products.map((product) => product.sku)).size,
    discarded: discarded.length,
    unavailable: products.filter((product) => !product.available).length,
    withoutFragranceMatch: discarded.filter((product) => product.reason === "Sin coincidencia UCP en Fragancias").length,
    discardedByCategory: discarded.reduce((counts, product) => {
      const category = product.categories.map((item) => `${item.taxonomy}:${item.value}`).join(", ") || "Sin categoría";
      counts[category] = (counts[category] || 0) + 1;
      return counts;
    }, {}),
    failures: 0,
    finishedAt: new Date().toISOString(),
  };
  await save();
  console.log(JSON.stringify(checkpoint.summary, null, 2));
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
