const { query } = require("../data/pgDatabase");
const catalogRepository = require("./catalogRepository");

// Debe coincidir con STARTS_AT en frontend/src/features/promo/components/BlackFridayPromo.tsx
const CYBER_STARTS_AT = "2026-11-27T03:00:00.000Z";
const TRENDING_LIMIT = 8;

function productIdFromPage(page) {
  const match = /^\/perfumes\/([^/?]+)/.exec(page || "");
  return match ? match[1] : null;
}

function buildProductIndex(products) {
  const index = new Map();
  for (const product of products) {
    index.set(product.id, product);
    for (const alias of product.aliases || []) index.set(alias, product);
  }
  return index;
}

// Agrupa las vistas de ficha de producto por perfume (sumando alias de tiendas
// distintas de un mismo perfume fusionado) y descarta lo agotado o sin precio
// real antes de ordenar por popularidad.
function rankTrendingPerfumes(pageViewRows, productIndex, limit = TRENDING_LIMIT) {
  const viewsById = new Map();
  for (const row of pageViewRows) {
    const id = productIdFromPage(row.page);
    if (!id) continue;
    viewsById.set(id, (viewsById.get(id) || 0) + 1);
  }

  const merged = new Map();
  for (const [id, views] of viewsById) {
    const product = productIndex.get(id);
    if (!product || !product.available || !(product.basePrice > 0)) continue;
    const current = merged.get(product.id);
    merged.set(product.id, { product, views: (current?.views || 0) + views });
  }

  return [...merged.values()].sort((first, second) => second.views - first.views).slice(0, limit);
}

async function getTrendingCyberPerfumes() {
  const [{ rows }, products] = await Promise.all([
    query(
      "SELECT page, occurred_at FROM analytics_events WHERE occurred_at >= $1 ORDER BY occurred_at ASC",
      [CYBER_STARTS_AT]
    ),
    catalogRepository.getProducts(),
  ]);
  return rankTrendingPerfumes(rows || [], buildProductIndex(products));
}

module.exports = { getTrendingCyberPerfumes, rankTrendingPerfumes, productIdFromPage, CYBER_STARTS_AT };
