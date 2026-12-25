const { searchCatalog } = require('../models/catalogSearch');
const { getBestDeals } = require('../models/bestDeals');
const { getComparison, pricesForProduct } = require('../models/priceService');
const { getProducts } = require('../models/catalogRepository');
const { query } = require('../data/pgDatabase');

async function search(q, pageSize) { return (await searchCatalog({ q, pageSize })).items; }
async function top() {
  return (await getBestDeals()).slice(0, 10).map(item => ({ ...item, prices: pricesForProduct(item.product) }));
}
async function stores() {
  const counts = new Map();
  for (const item of await getComparison('')) {
    for (const name of new Set(item.prices.map(p => p.storeName))) counts.set(name, (counts.get(name) || 0) + 1);
  }
  return [...counts].sort(([a], [b]) => a.localeCompare(b, 'es'));
}
async function drops() {
  const products = await getProducts();
  // Una observación por día: comparar las dos últimas fechas observadas por
  // tienda/SKU, nunca la mediana histórica ni tiendas distintas.
  const result = await query(`SELECT DISTINCT ON (source, sku) source, sku, price,
    LAG(price) OVER (PARTITION BY source, sku ORDER BY observed_on) AS previous_price
    FROM price_history WHERE available = TRUE AND price > 0
    ORDER BY source, sku, observed_on DESC`);
  return computeSnapshotDrops(products, result.rows);
}
function computeSnapshotDrops(products, rows) {
  const history = new Map(rows.map(row => [`${row.source}:${row.sku}`, row]));
  return products.filter(p => p.available && !p.priceIsMock).flatMap(product => {
    const candidates = (product.offers || []).filter(o => o.available && !o.priceIsMock).map(o => {
      const h = history.get(`${o.source}:${o.sku}`);
      return h && Number(h.price) === o.price && h.previous_price > o.price
        ? { previous: Number(h.previous_price), price: o.price, pct: 1 - o.price / h.previous_price } : null;
    }).filter(d => d && d.pct <= 0.8).sort((a, b) => b.pct - a.pct);
    const drop = candidates[0];
    return drop ? [{ product, prices: pricesForProduct(product), minPrice: drop.price, maxPrice: drop.previous, pct: drop.pct }] : [];
  }).sort((a, b) => b.pct - a.pct).slice(0, 10);
}
module.exports = { search, top, stores, drops, computeSnapshotDrops };
