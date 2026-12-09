const { upsertProduct, listProducts, replaceProducts } = require("../data/catalogDatabase");
const { invalidateCatalogCache } = require("../models/catalogRepository");
const { scrapeProductOrFallback, scrapePerfumeCatalog } = require("../services/falabellaScraper");
const {
  scrapeProductOrFallback: scrapeRipleyProductOrFallback,
  scrapePerfumeCatalog: scrapeRipleyPerfumeCatalog,
} = require("../services/ripleyScraper");
const { startCatalogSync, getCatalogSyncJob } = require("../services/catalogSyncJob");
const {
  scrapeProductOrFallback: scrapeAlishaProductOrFallback,
  scrapePerfumeCatalog: scrapeAlishaPerfumeCatalog,
} = require("../services/alishaScraper");
const {
  scrapeProductOrFallback: scrapeSilkProductOrFallback,
  scrapePerfumeCatalog: scrapeSilkPerfumeCatalog,
} = require("../services/silkScraper");
const {
  scrapeProductOrFallback: scrapeEliteProductOrFallback,
  scrapePerfumeCatalog: scrapeElitePerfumeCatalog,
} = require("../services/eliteScraper");
const {
  scrapeProductOrFallback: scrapeLeparisProductOrFallback,
  scrapePerfumeCatalog: scrapeLeparisPerfumeCatalog,
} = require("../services/leparisScraper");
const {
  scrapeProductOrFallback: scrapeDreamsProductOrFallback,
  scrapePerfumeCatalog: scrapeDreamsPerfumeCatalog,
} = require("../services/dreamsScraper");
const {
  scrapeProductOrFallback: scrapeCosmeticProductOrFallback,
  scrapePerfumeCatalog: scrapeCosmeticPerfumeCatalog,
} = require("../services/cosmeticScraper");
const {
  scrapeProductOrFallback: scrapeAvinariProductOrFallback,
  scrapePerfumeCatalog: scrapeAvinariPerfumeCatalog,
} = require("../services/avinariScraper");
const {
  scrapePerfumeCatalog: scrapeParisPerfumeCatalog,
} = require("../services/parisScraper");
const {
  scrapePerfumeCatalog: scrapeAbcPerfumeCatalog,
} = require("../services/abcScraper");
const {
  scrapePerfumeCatalog: scrapePreunicPerfumeCatalog,
} = require("../services/preunicScraper");
const {
  scrapePerfumeCatalog: scrapeLodoroPerfumeCatalog,
} = require("../services/lodoroScraper");
const { scrapePerfumeCatalog: scrapeHitesPerfumeCatalog } = require("../services/hitesScraper");

async function syncFalabella(req, res, next) {
  try {
    const urls = req.body?.productUrls;
    if (!Array.isArray(urls) || urls.length < 1 || urls.length > 25 || urls.some((url) => typeof url !== "string")) {
      return res.status(400).json({ error: "productUrls debe ser un arreglo de 1 a 25 URLs de producto." });
    }
    const results = [];
    for (const url of urls) {
      try {
        const { product, warning } = await scrapeProductOrFallback(url);
        await upsertProduct(product);
        results.push({ url, ok: true, product, ...(warning ? { warning } : {}) });
      } catch (error) {
        results.push({ url, ok: false, error: error.message });
      }
    }
    if (results.some((result) => result.ok)) invalidateCatalogCache("falabella-cl");
    res.status(results.every((result) => result.ok) ? 200 : 207).json({ results });
  } catch (error) {
    next(error);
  }
}

async function syncPerfumeCatalog(req, res, next) {
  try {
    if (req.body?.fullCatalog) {
      return res.status(202).json({ job: startCatalogSync("falabella-cl") });
    }
    const maxProducts = Number(req.body?.maxProducts || (req.body?.fullCatalog ? 24 : 12));
    if (!Number.isInteger(maxProducts) || maxProducts < 1 || maxProducts > 24) {
      return res.status(400).json({ error: "maxProducts debe ser un entero entre 1 y 24." });
    }
    const results = await scrapePerfumeCatalog(maxProducts);
    for (const result of results.filter((item) => item.ok)) await upsertProduct(result.product);
    if (results.some((result) => result.ok)) invalidateCatalogCache("falabella-cl");
    res.status(results.every((result) => result.ok) ? 200 : 207).json({ results });
  } catch (error) {
    next(error);
  }
}

function listFalabella(_req, res) {
  res.json({ products: listProducts("falabella-cl") });
}

async function syncRipley(req, res, next) {
  try {
    const urls = req.body?.productUrls;
    if (!Array.isArray(urls) || urls.length < 1 || urls.length > 25 || urls.some((url) => typeof url !== "string")) {
      return res.status(400).json({ error: "productUrls debe ser un arreglo de 1 a 25 URLs de producto." });
    }
    const results = [];
    for (const url of urls) {
      try {
        const { product, warning } = await scrapeRipleyProductOrFallback(url);
        await upsertProduct(product);
        results.push({ url, ok: true, product, ...(warning ? { warning } : {}) });
      } catch (error) {
        results.push({ url, ok: false, error: error.message });
      }
    }
    if (results.some((result) => result.ok)) invalidateCatalogCache("ripley-cl");
    res.status(results.every((result) => result.ok) ? 200 : 207).json({ results });
  } catch (error) {
    next(error);
  }
}

async function syncRipleyPerfumeCatalog(req, res, next) {
  try {
    if (req.body?.fullCatalog) {
      return res.status(202).json({ job: startCatalogSync("ripley-cl") });
    }
    const maxProducts = Number(req.body?.maxProducts || (req.body?.fullCatalog ? 60 : 12));
    if (!Number.isInteger(maxProducts) || maxProducts < 1 || maxProducts > 60) {
      return res.status(400).json({ error: "maxProducts debe ser un entero entre 1 y 60." });
    }
    const results = await scrapeRipleyPerfumeCatalog(maxProducts);
    const products = results.filter((result) => result.ok).map((result) => result.product);
    if (products.length) {
      await replaceProducts("ripley-cl", products);
      invalidateCatalogCache("ripley-cl");
    }
    res.status(results.every((result) => result.ok) ? 200 : 207).json({ results });
  } catch (error) {
    next(error);
  }
}

function getSyncJob(req, res) {
  const job = getCatalogSyncJob(req.params.jobId);
  if (!job) return res.status(404).json({ error: "Sincronización no encontrada." });
  res.json({ job });
}

function listRipley(_req, res) {
  res.json({ products: listProducts("ripley-cl") });
}

async function syncAlisha(req, res, next) {
  try {
    const urls = req.body?.productUrls;
    if (!Array.isArray(urls) || urls.length < 1 || urls.length > 25 || urls.some((url) => typeof url !== "string")) {
      return res.status(400).json({ error: "productUrls debe ser un arreglo de 1 a 25 URLs de producto." });
    }
    const results = [];
    for (const url of urls) {
      try {
        const { product, warning } = await scrapeAlishaProductOrFallback(url);
        await upsertProduct(product);
        results.push({ url, ok: true, product, ...(warning ? { warning } : {}) });
      } catch (error) {
        results.push({ url, ok: false, error: error.message });
      }
    }
    if (results.some((result) => result.ok)) invalidateCatalogCache("alisha-cl");
    res.status(results.every((result) => result.ok) ? 200 : 207).json({ results });
  } catch (error) {
    next(error);
  }
}

async function syncAlishaPerfumeCatalog(req, res, next) {
  try {
    if (req.body?.fullCatalog) {
      return res.status(202).json({ job: startCatalogSync("alisha-cl") });
    }
    const maxProducts = Number(req.body?.maxProducts || 12);
    if (!Number.isInteger(maxProducts) || maxProducts < 1 || maxProducts > 250) {
      return res.status(400).json({ error: "maxProducts debe ser un entero entre 1 y 250." });
    }
    const results = await scrapeAlishaPerfumeCatalog(maxProducts);
    for (const result of results.filter((item) => item.ok)) await upsertProduct(result.product);
    if (results.some((result) => result.ok)) invalidateCatalogCache("alisha-cl");
    res.status(results.every((result) => result.ok) ? 200 : 207).json({ results });
  } catch (error) {
    next(error);
  }
}

function listAlisha(_req, res) {
  res.json({ products: listProducts("alisha-cl") });
}

async function syncSilk(req, res, next) {
  try {
    const urls = req.body?.productUrls;
    if (!Array.isArray(urls) || urls.length < 1 || urls.length > 25 || urls.some((url) => typeof url !== "string")) {
      return res.status(400).json({ error: "productUrls debe ser un arreglo de 1 a 25 URLs de producto." });
    }
    const results = [];
    for (const url of urls) {
      try {
        const { product, warning } = await scrapeSilkProductOrFallback(url);
        await upsertProduct(product);
        results.push({ url, ok: true, product, ...(warning ? { warning } : {}) });
      } catch (error) {
        results.push({ url, ok: false, error: error.message });
      }
    }
    if (results.some((result) => result.ok)) invalidateCatalogCache("silk-cl");
    res.status(results.every((result) => result.ok) ? 200 : 207).json({ results });
  } catch (error) {
    next(error);
  }
}

async function syncSilkPerfumeCatalog(req, res, next) {
  try {
    if (req.body?.fullCatalog) {
      return res.status(202).json({ job: startCatalogSync("silk-cl") });
    }
    const maxProducts = Number(req.body?.maxProducts || 12);
    if (!Number.isInteger(maxProducts) || maxProducts < 1 || maxProducts > 250) {
      return res.status(400).json({ error: "maxProducts debe ser un entero entre 1 y 250." });
    }
    const results = await scrapeSilkPerfumeCatalog(maxProducts);
    for (const result of results.filter((item) => item.ok)) await upsertProduct(result.product);
    if (results.some((result) => result.ok)) invalidateCatalogCache("silk-cl");
    res.status(results.every((result) => result.ok) ? 200 : 207).json({ results });
  } catch (error) {
    next(error);
  }
}

function listSilk(_req, res) {
  res.json({ products: listProducts("silk-cl") });
}

async function syncElite(req, res, next) {
  try {
    const urls = req.body?.productUrls;
    if (!Array.isArray(urls) || urls.length < 1 || urls.length > 25 || urls.some((url) => typeof url !== "string")) {
      return res.status(400).json({ error: "productUrls debe ser un arreglo de 1 a 25 URLs de producto." });
    }
    const results = [];
    for (const url of urls) {
      try {
        const { product, warning } = await scrapeEliteProductOrFallback(url);
        await upsertProduct(product);
        results.push({ url, ok: true, product, ...(warning ? { warning } : {}) });
      } catch (error) {
        results.push({ url, ok: false, error: error.message });
      }
    }
    if (results.some((result) => result.ok)) invalidateCatalogCache("elite-cl");
    res.status(results.every((result) => result.ok) ? 200 : 207).json({ results });
  } catch (error) {
    next(error);
  }
}

async function syncElitePerfumeCatalog(req, res, next) {
  try {
    if (req.body?.fullCatalog) {
      return res.status(202).json({ job: startCatalogSync("elite-cl") });
    }
    const maxProducts = Number(req.body?.maxProducts || 12);
    if (!Number.isInteger(maxProducts) || maxProducts < 1 || maxProducts > 250) {
      return res.status(400).json({ error: "maxProducts debe ser un entero entre 1 y 250." });
    }
    const results = await scrapeElitePerfumeCatalog(maxProducts);
    for (const result of results.filter((item) => item.ok)) await upsertProduct(result.product);
    if (results.some((result) => result.ok)) invalidateCatalogCache("elite-cl");
    res.status(results.every((result) => result.ok) ? 200 : 207).json({ results });
  } catch (error) {
    next(error);
  }
}

function listElite(_req, res) {
  res.json({ products: listProducts("elite-cl") });
}

async function syncLeparis(req, res, next) {
  try {
    const urls = req.body?.productUrls;
    if (!Array.isArray(urls) || urls.length < 1 || urls.length > 25 || urls.some((url) => typeof url !== "string")) {
      return res.status(400).json({ error: "productUrls debe ser un arreglo de 1 a 25 URLs de producto." });
    }
    const results = [];
    for (const url of urls) {
      try {
        const { product, warning } = await scrapeLeparisProductOrFallback(url);
        await upsertProduct(product);
        results.push({ url, ok: true, product, ...(warning ? { warning } : {}) });
      } catch (error) {
        results.push({ url, ok: false, error: error.message });
      }
    }
    if (results.some((result) => result.ok)) invalidateCatalogCache("leparis-cl");
    res.status(results.every((result) => result.ok) ? 200 : 207).json({ results });
  } catch (error) {
    next(error);
  }
}

async function syncLeparisPerfumeCatalog(req, res, next) {
  try {
    if (req.body?.fullCatalog) {
      return res.status(202).json({ job: startCatalogSync("leparis-cl") });
    }
    const maxProducts = Number(req.body?.maxProducts || 12);
    if (!Number.isInteger(maxProducts) || maxProducts < 1 || maxProducts > 250) {
      return res.status(400).json({ error: "maxProducts debe ser un entero entre 1 y 250." });
    }
    const results = await scrapeLeparisPerfumeCatalog(maxProducts);
    for (const result of results.filter((item) => item.ok)) await upsertProduct(result.product);
    if (results.some((result) => result.ok)) invalidateCatalogCache("leparis-cl");
    res.status(results.every((result) => result.ok) ? 200 : 207).json({ results });
  } catch (error) {
    next(error);
  }
}

function listLeparis(_req, res) {
  res.json({ products: listProducts("leparis-cl") });
}

async function syncDreams(req, res, next) {
  try {
    const urls = req.body?.productUrls;
    if (!Array.isArray(urls) || urls.length < 1 || urls.length > 25 || urls.some((url) => typeof url !== "string")) {
      return res.status(400).json({ error: "productUrls debe ser un arreglo de 1 a 25 URLs de producto." });
    }
    const results = [];
    for (const url of urls) {
      try {
        const { product, warning } = await scrapeDreamsProductOrFallback(url);
        await upsertProduct(product);
        results.push({ url, ok: true, product, ...(warning ? { warning } : {}) });
      } catch (error) {
        results.push({ url, ok: false, error: error.message });
      }
    }
    if (results.some((result) => result.ok)) invalidateCatalogCache("dreams-cl");
    res.status(results.every((result) => result.ok) ? 200 : 207).json({ results });
  } catch (error) {
    next(error);
  }
}

async function syncDreamsPerfumeCatalog(req, res, next) {
  try {
    if (req.body?.fullCatalog) {
      return res.status(202).json({ job: startCatalogSync("dreams-cl") });
    }
    const maxProducts = Number(req.body?.maxProducts || 12);
    if (!Number.isInteger(maxProducts) || maxProducts < 1 || maxProducts > 250) {
      return res.status(400).json({ error: "maxProducts debe ser un entero entre 1 y 250." });
    }
    const results = await scrapeDreamsPerfumeCatalog(maxProducts);
    for (const result of results.filter((item) => item.ok)) await upsertProduct(result.product);
    if (results.some((result) => result.ok)) invalidateCatalogCache("dreams-cl");
    res.status(results.every((result) => result.ok) ? 200 : 207).json({ results });
  } catch (error) {
    next(error);
  }
}

function listDreams(_req, res) {
  res.json({ products: listProducts("dreams-cl") });
}

async function syncCosmetic(req, res, next) {
  try {
    const urls = req.body?.productUrls;
    if (!Array.isArray(urls) || urls.length < 1 || urls.length > 25 || urls.some((url) => typeof url !== "string")) {
      return res.status(400).json({ error: "productUrls debe ser un arreglo de 1 a 25 URLs de producto." });
    }
    const results = [];
    for (const url of urls) {
      try {
        const { product, warning } = await scrapeCosmeticProductOrFallback(url);
        await upsertProduct(product);
        results.push({ url, ok: true, product, ...(warning ? { warning } : {}) });
      } catch (error) {
        results.push({ url, ok: false, error: error.message });
      }
    }
    if (results.some((result) => result.ok)) invalidateCatalogCache("cosmetic-cl");
    res.status(results.every((result) => result.ok) ? 200 : 207).json({ results });
  } catch (error) {
    next(error);
  }
}

async function syncCosmeticPerfumeCatalog(req, res, next) {
  try {
    if (req.body?.fullCatalog) {
      return res.status(202).json({ job: startCatalogSync("cosmetic-cl") });
    }
    const maxProducts = Number(req.body?.maxProducts || 12);
    if (!Number.isInteger(maxProducts) || maxProducts < 1 || maxProducts > 250) {
      return res.status(400).json({ error: "maxProducts debe ser un entero entre 1 y 250." });
    }
    const results = await scrapeCosmeticPerfumeCatalog(maxProducts);
    for (const result of results.filter((item) => item.ok)) await upsertProduct(result.product);
    if (results.some((result) => result.ok)) invalidateCatalogCache("cosmetic-cl");
    res.status(results.every((result) => result.ok) ? 200 : 207).json({ results });
  } catch (error) {
    next(error);
  }
}

function listCosmetic(_req, res) {
  res.json({ products: listProducts("cosmetic-cl") });
}

async function syncAvinari(req, res, next) {
  try {
    const urls = req.body?.productUrls;
    if (!Array.isArray(urls) || urls.length < 1 || urls.length > 25 || urls.some((url) => typeof url !== "string")) {
      return res.status(400).json({ error: "productUrls debe ser un arreglo de 1 a 25 URLs de producto." });
    }
    const results = [];
    for (const url of urls) {
      try {
        const { product, warning } = await scrapeAvinariProductOrFallback(url);
        await upsertProduct(product);
        results.push({ url, ok: true, product, ...(warning ? { warning } : {}) });
      } catch (error) {
        results.push({ url, ok: false, error: error.message });
      }
    }
    if (results.some((result) => result.ok)) invalidateCatalogCache("avinari-cl");
    res.status(results.every((result) => result.ok) ? 200 : 207).json({ results });
  } catch (error) {
    next(error);
  }
}

async function syncAvinariPerfumeCatalog(req, res, next) {
  try {
    if (req.body?.fullCatalog) {
      return res.status(202).json({ job: startCatalogSync("avinari-cl") });
    }
    const maxProducts = Number(req.body?.maxProducts || 12);
    if (!Number.isInteger(maxProducts) || maxProducts < 1 || maxProducts > 250) {
      return res.status(400).json({ error: "maxProducts debe ser un entero entre 1 y 250." });
    }
    const results = await scrapeAvinariPerfumeCatalog(maxProducts);
    for (const result of results.filter((item) => item.ok)) await upsertProduct(result.product);
    if (results.some((result) => result.ok)) invalidateCatalogCache("avinari-cl");
    res.status(results.every((result) => result.ok) ? 200 : 207).json({ results });
  } catch (error) {
    next(error);
  }
}

function listAvinari(_req, res) {
  res.json({ products: listProducts("avinari-cl") });
}

async function syncParis(req, res, next) {
  try {
    const maxProducts = Number(req.body?.maxProducts || 12);
    if (!Number.isInteger(maxProducts) || maxProducts < 1 || maxProducts > 24) {
      return res.status(400).json({ error: "maxProducts debe ser un entero entre 1 y 24." });
    }
    const results = await scrapeParisPerfumeCatalog(maxProducts);
    const products = results.filter((result) => result.ok).map((result) => result.product);
    if (products.length) {
      await replaceProducts("paris-cl", products);
      invalidateCatalogCache("paris-cl");
    }
    res.status(200).json({ results });
  } catch (error) {
    next(error);
  }
}

async function syncParisPerfumeCatalog(req, res, next) {
  try {
    if (req.body?.fullCatalog) {
      return res.status(202).json({ job: startCatalogSync("paris-cl") });
    }
    return syncParis(req, res, next);
  } catch (error) {
    next(error);
  }
}

function listParis(_req, res) {
  res.json({ products: listProducts("paris-cl") });
}

async function syncAbc(req, res, next) {
  try {
    const maxProducts = Number(req.body?.maxProducts || 12);
    if (!Number.isInteger(maxProducts) || maxProducts < 1 || maxProducts > 48) {
      return res.status(400).json({ error: "maxProducts debe ser un entero entre 1 y 48." });
    }
    const results = await scrapeAbcPerfumeCatalog(maxProducts);
    const products = results.filter((result) => result.ok).map((result) => result.product);
    if (products.length) {
      await replaceProducts("abc-cl", products);
      invalidateCatalogCache("abc-cl");
    }
    res.status(200).json({ results });
  } catch (error) {
    next(error);
  }
}

async function syncAbcPerfumeCatalog(req, res, next) {
  try {
    if (req.body?.fullCatalog) {
      return res.status(202).json({ job: startCatalogSync("abc-cl") });
    }
    return syncAbc(req, res, next);
  } catch (error) {
    next(error);
  }
}

function listAbc(_req, res) {
  res.json({ products: listProducts("abc-cl") });
}

async function syncPreunic(req, res, next) {
  try {
    const maxProducts = Number(req.body?.maxProducts || 24);
    if (!Number.isInteger(maxProducts) || maxProducts < 1 || maxProducts > 250) {
      return res.status(400).json({ error: "maxProducts debe ser un entero entre 1 y 250." });
    }
    const results = await scrapePreunicPerfumeCatalog(maxProducts);
    const products = results.filter((result) => result.ok).map((result) => result.product);
    if (products.length) {
      await replaceProducts("preunic-cl", products);
      invalidateCatalogCache("preunic-cl");
    }
    res.status(200).json({ results });
  } catch (error) {
    next(error);
  }
}

async function syncPreunicPerfumeCatalog(req, res, next) {
  try {
    if (req.body?.fullCatalog) {
      return res.status(202).json({ job: startCatalogSync("preunic-cl") });
    }
    return syncPreunic(req, res, next);
  } catch (error) {
    next(error);
  }
}

function listPreunic(_req, res) {
  res.json({ products: listProducts("preunic-cl") });
}

async function syncLodoro(req, res, next) {
  try {
    const maxProducts = Number(req.body?.maxProducts || 24);
    if (!Number.isInteger(maxProducts) || maxProducts < 1 || maxProducts > 24) {
      return res.status(400).json({ error: "maxProducts debe ser un entero entre 1 y 24." });
    }
    const results = await scrapeLodoroPerfumeCatalog(maxProducts);
    const products = results.filter((result) => result.ok).map((result) => result.product);
    if (products.length) {
      await replaceProducts("lodoro-cl", products);
      invalidateCatalogCache("lodoro-cl");
    }
    res.status(200).json({ results });
  } catch (error) {
    next(error);
  }
}

async function syncLodoroPerfumeCatalog(req, res, next) {
  try {
    if (req.body?.fullCatalog) {
      return res.status(202).json({ job: startCatalogSync("lodoro-cl") });
    }
    return syncLodoro(req, res, next);
  } catch (error) {
    next(error);
  }
}

function listLodoro(_req, res) {
  res.json({ products: listProducts("lodoro-cl") });
}

async function syncHites(req, res, next) {
  try {
    const maxProducts = Number(req.body?.maxProducts || 12);
    if (!Number.isInteger(maxProducts) || maxProducts < 1 || maxProducts > 48) {
      return res.status(400).json({ error: "maxProducts debe ser un entero entre 1 y 48." });
    }
    const results = await scrapeHitesPerfumeCatalog(maxProducts);
    for (const result of results.filter((item) => item.ok)) await upsertProduct(result.product);
    if (results.some((result) => result.ok)) invalidateCatalogCache("hites-cl");
    res.status(200).json({ results });
  } catch (error) {
    next(error);
  }
}

async function syncHitesPerfumeCatalog(req, res, next) {
  try {
    if (req.body?.fullCatalog) {
      return res.status(202).json({ job: startCatalogSync("hites-cl") });
    }
    return syncHites(req, res, next);
  } catch (error) {
    next(error);
  }
}

function listHites(_req, res) {
  res.json({ products: listProducts("hites-cl") });
}

module.exports = {
  syncFalabella,
  syncPerfumeCatalog,
  listFalabella,
  syncRipley,
  syncRipleyPerfumeCatalog,
  listRipley,
  syncAlisha,
  syncAlishaPerfumeCatalog,
  listAlisha,
  syncSilk,
  syncSilkPerfumeCatalog,
  listSilk,
  syncElite,
  syncElitePerfumeCatalog,
  listElite,
  syncLeparis,
  syncLeparisPerfumeCatalog,
  listLeparis,
  syncDreams,
  syncDreamsPerfumeCatalog,
  listDreams,
  syncCosmetic,
  syncCosmeticPerfumeCatalog,
  listCosmetic,
  syncAvinari,
  syncAvinariPerfumeCatalog,
  listAvinari,
  syncParis,
  syncParisPerfumeCatalog,
  listParis,
  syncAbc,
  syncAbcPerfumeCatalog,
  listAbc,
  syncPreunic,
  syncPreunicPerfumeCatalog,
  listPreunic,
  syncLodoro,
  syncLodoroPerfumeCatalog,
  listLodoro,
  syncHites,
  syncHitesPerfumeCatalog,
  listHites,
  getSyncJob,
};
