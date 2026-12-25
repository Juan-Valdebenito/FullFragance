const { randomUUID } = require("crypto");
const ownOffers = require('../data/ownOffersDatabase');
const { replaceProducts, readCatalogSingles } = require("../data/catalogDatabase");
const { invalidateCatalogCache, loadCatalogRows } = require("../models/catalogRepository");
const { splitStoreProducts, mergeRows } = require("../models/catalogPrune");
const { catalogMinStores } = require("../config/env");
const { scrapeDirectCatalogPage: scrapeFalabellaPage } = require("./falabellaScraper");
const { scrapeDirectCatalogPage: scrapeRipleyPage } = require("./ripleyScraper");
const { scrapeDirectCatalogPage: scrapeAlishaPage } = require("./alishaScraper");
const { scrapeDirectCatalogPage: scrapeSilkPage } = require("./silkScraper");
const { scrapeDirectCatalogPage: scrapeElitePage } = require("./eliteScraper");
const { scrapeDirectCatalogPage: scrapeLeparisPage } = require("./leparisScraper");
const { scrapeDirectCatalogPage: scrapeDreamsPage } = require("./dreamsScraper");
const { scrapeDirectCatalogPage: scrapeCosmeticPage } = require("./cosmeticScraper");
const { scrapeDirectCatalogPage: scrapeAvinariPage } = require("./avinariScraper");
const { scrapeDirectCatalogPage: scrapeParisPage } = require("./parisScraper");
const { scrapeDirectCatalogPage: scrapeAbcPage } = require("./abcScraper");
const { scrapeDirectCatalogPage: scrapePreunicPage } = require("./preunicScraper");
const { scrapeDirectCatalogPage: scrapeLodoroPage } = require("./lodoroScraper");
const { scrapeDirectCatalogPage: scrapeHitesPage } = require("./hitesScraper");

const jobs = new Map();
const activeBySource = new Map();
const pending = [];
const MAX_CONCURRENT = 3;
let runningCount = 0;

function drainQueue() {
  while (runningCount < MAX_CONCURRENT && pending.length) {
    const job = pending.shift();
    runningCount += 1;
    void run(job).finally(() => {
      runningCount -= 1;
      drainQueue();
    });
  }
}
const scrapers = {
  "falabella-cl": scrapeFalabellaPage,
  "ripley-cl": scrapeRipleyPage,
  "alisha-cl": scrapeAlishaPage,
  "silk-cl": scrapeSilkPage,
  "elite-cl": scrapeElitePage,
  "leparis-cl": scrapeLeparisPage,
  "dreams-cl": scrapeDreamsPage,
  "cosmetic-cl": scrapeCosmeticPage,
  "avinari-cl": scrapeAvinariPage,
  "paris-cl": scrapeParisPage,
  "abc-cl": scrapeAbcPage,
  "preunic-cl": scrapePreunicPage,
  "lodoro-cl": scrapeLodoroPage,
  "hites-cl": scrapeHitesPage,
};

function publicJob(job) {
  return {
    id: job.id,
    source: job.source,
    status: job.status,
    currentPage: job.currentPage,
    totalPages: job.totalPages,
    scanned: job.scanned,
    discarded: job.discarded,
    imported: job.imported,
    singleStore: job.singleStore ?? null,
    targetProducts: job.targetProducts || null,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt || null,
    error: job.error || null,
    phase: job.phase,
    scrapeDurationMs: job.scrapeDurationMs ?? null,
    saveDurationMs: job.saveDurationMs ?? null,
  };
}

async function run(job) {
  const products = new Map();
  const scrapeStarted = Date.now();
  let saveStarted;
  job.phase = "scraping";
  try {
    await ownOffers.startRun(job);
    for (let page = 1; page <= job.totalPages; page += 1) {
      const result = await scrapers[job.source](page);
      job.totalPages = result.totalPages;
      job.currentPage = page;
      job.scanned += result.scanned;
      job.discarded += result.discarded || 0;
      if (result.directTotal) job.targetProducts = result.directTotal;
      result.products.forEach((product) => products.set(product.sku, product));
      await ownOffers.stagePage(job, result.products);
      job.imported = products.size;
    }
    job.scrapeDurationMs = Date.now() - scrapeStarted;
    job.phase = "saving";
    saveStarted = Date.now();
    const { keep, singles } = await withoutSingleStore(job.source, [...products.values()]);
    job.singleStore = singles?.length ?? null;
    await replaceProducts(job.source, keep, singles ? { singles } : undefined);
    job.saveDurationMs = Date.now() - saveStarted;
    invalidateCatalogCache(job.source);
    await ownOffers.finishRun(job);
    job.status = "completed";
  } catch (error) {
    job.status = "failed";
    job.error = error.message;
    await ownOffers.failRun(job, error).catch(err => console.warn('[own-offers] failed run cleanup:', err.message));
  } finally {
    if (saveStarted === undefined) job.scrapeDurationMs = Date.now() - scrapeStarted;
    else job.saveDurationMs = Date.now() - saveStarted;
    job.phase = job.status;
    job.finishedAt = new Date().toISOString();
    console.info("[catalog-sync]", JSON.stringify(publicJob(job)));
    activeBySource.delete(job.source);
  }
}

// Only perfumes that another store also sells are stored (see catalogPrune).
// If the other stores cannot be read, everything is stored as before rather
// than throwing the scrape away; singles is then null so catalog_singles is
// left untouched.
async function withoutSingleStore(source, products) {
  if (catalogMinStores <= 1) return { keep: products, singles: null };
  try {
    const sources = Object.keys(scrapers).filter((other) => other !== source);
    const [stored, singles] = await Promise.all([loadCatalogRows(sources), readCatalogSingles()]);
    return await splitStoreProducts(source, products, mergeRows(stored, singles), catalogMinStores);
  } catch (error) {
    console.warn(`[catalog-sync] ${source}: no se pudo filtrar los perfumes de una sola tienda, se guardan todos:`, error.message);
    return { keep: products, singles: null };
  }
}

function startCatalogSync(source) {
  if (!scrapers[source]) throw new Error("Fuente de catálogo no soportada.");
  const activeId = activeBySource.get(source);
  if (activeId) return publicJob(jobs.get(activeId));
  const job = {
    id: randomUUID(),
    source,
    status: "running",
    phase: "queued",
    currentPage: 0,
    totalPages: 1,
    scanned: 0,
    discarded: 0,
    imported: 0,
    targetProducts: null,
    startedAt: new Date().toISOString(),
  };
  jobs.set(job.id, job);
  activeBySource.set(source, job.id);
  pending.push(job);
  setImmediate(drainQueue);
  return publicJob(job);
}

function getCatalogSyncJob(id) {
  const job = jobs.get(id);
  return job ? publicJob(job) : null;
}

// Último job de cada tienda en este proceso (se pierde al reiniciar).
function listLatestJobs() {
  const latest = new Map();
  for (const job of jobs.values()) {
    const current = latest.get(job.source);
    if (!current || job.startedAt > current.startedAt) latest.set(job.source, job);
  }
  return [...latest.values()].map(publicJob);
}

module.exports = { startCatalogSync, getCatalogSyncJob, listLatestJobs, SUPPORTED_SOURCES: Object.keys(scrapers) };
