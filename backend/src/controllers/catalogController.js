const catalogRepository = require("../models/catalogRepository");
const { getBestDeals } = require("../models/bestDeals");
const catalogSearch = require("../models/catalogSearch");
const { getPriceDrops } = require("../models/priceDrops");

// El catálogo se refresca por cron cada varias horas, así que el navegador y el
// CDN pueden servirlo sin volver a golpear el backend durante la navegación.
function catalogCacheHeader(res) {
  res.set("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
}

async function listNotes(_req, res, next) {
  try {
    const notes = await catalogRepository.getOlfactoryNotes();
    catalogCacheHeader(res);
    res.json({ notes });
  } catch (err) {
    next(err);
  }
}

async function listProducts(_req, res, next) {
  try {
    const products = await catalogRepository.getProducts();
    catalogCacheHeader(res);
    res.json({ products });
  } catch (err) {
    next(err);
  }
}

async function featuredProducts(_req, res, next) {
  try {
    const allProducts = await catalogRepository.getProducts();
    const products = allProducts
      .filter((product) => product.available && product.basePrice > 0)
      .sort((first, second) => {
        const comparison = (second.matchedStores || 0) - (first.matchedStores || 0);
        return comparison || first.basePrice - second.basePrice;
      })
      .slice(0, 10);
    catalogCacheHeader(res);
    res.json({ products });
  } catch (err) {
    next(err);
  }
}

async function dealOfDay(_req, res, next) {
  try {
    const best = (await getBestDeals())[0];

    if (!best) return res.json({ deal: null });

    catalogCacheHeader(res);
    res.json({
      deal: best.product,
      minPrice: best.minPrice,
      maxPrice: best.maxPrice,
      savings: best.savings,
      savingsPct: best.savingsPct,
    });
  } catch (err) {
    next(err);
  }
}

async function dealsOfDay(_req, res, next) {
  try {
    const deals = await getBestDeals();
    catalogCacheHeader(res);
    res.json({
      deals: deals.map(({ product, minPrice, maxPrice, savings, savingsPct }) => ({
        deal: product,
        minPrice,
        maxPrice,
        savings,
        savingsPct,
      })),
    });
  } catch (err) {
    next(err);
  }
}

// Perfumes cuyo precio actual está más bajo que su precio habitual histórico.
async function priceDrops(_req, res, next) {
  try {
    const drops = await getPriceDrops();
    catalogCacheHeader(res);
    res.json({ drops });
  } catch (err) {
    next(err);
  }
}

// Búsqueda paginada del catálogo: filtros, orden y opciones de los selectores
// se resuelven aquí y sólo viaja la página pedida.
async function searchProducts(req, res, next) {
  try {
    const result = await catalogSearch.searchCatalog(req.query);
    catalogCacheHeader(res);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function suggest(req, res, next) {
  try {
    const result = await catalogSearch.suggest(req.query.q);
    catalogCacheHeader(res);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function similarProducts(req, res, next) {
  try {
    const items = await catalogSearch.similarComparables(req.params.productId);
    if (!items) return res.status(404).json({ error: "Producto no encontrado." });
    catalogCacheHeader(res);
    res.json({ items });
  } catch (err) {
    next(err);
  }
}

// Ids para el sitemap: evita descargar el catálogo completo sólo para listar URLs.
async function productIds(req, res, next) {
  try {
    const minStores = Math.min(Math.max(Number.parseInt(req.query.minStores, 10) || 1, 1), 20);
    const ids = await catalogSearch.catalogIds({ minStores });
    catalogCacheHeader(res);
    res.json({ ids });
  } catch (err) {
    next(err);
  }
}

async function stats(_req, res, next) {
  try {
    const result = await catalogSearch.catalogStats();
    catalogCacheHeader(res);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

module.exports = { listNotes, listProducts, featuredProducts, dealOfDay, dealsOfDay, priceDrops, searchProducts, suggest, productIds, stats, similarProducts, catalogCacheHeader };
