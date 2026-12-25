const catalogRepository = require("./catalogRepository");

// Cantidad de ofertas que se envían al frontend; el cliente las baraja y
// muestra solo algunas, así la portada no repite siempre los mismos perfumes.
const DEALS_POOL_SIZE = 30;
// Algunas tiendas publican precios de relleno (ej. $9.999.999) en productos sin
// stock real. Se descartan los precios absurdos y, con 3+ tiendas, los que se
// alejan demasiado de la mediana del producto.
const MAX_REALISTIC_PRICE = 3000000;
const OUTLIER_FACTOR = 3;
const MAX_REALISTIC_SAVINGS_PCT = 80;

function median(values) {
  const sorted = [...values].sort((first, second) => first - second);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function realisticPrices(offers) {
  const prices = offers.map((offer) => offer.price).filter((price) => price > 0 && price < MAX_REALISTIC_PRICE);
  if (prices.length === 2 && Math.max(...prices) > Math.min(...prices) * 2.5) return [];
  if (prices.length < 3) return prices;
  const reference = median(prices);
  return prices.filter((price) => price <= reference * OUTLIER_FACTOR && price >= reference / OUTLIER_FACTOR);
}

// maxPrice conserva el campo público que la web usa como precio de comparación.
function savingsForOffers(offers = []) {
  const byStore = new Map();
  for (const [index, offer] of offers.entries()) {
    if (!offer.available || !(offer.price > 0)) continue;
    const key = offer.source || offer.storeId || offer.storeName || index;
    if (!byStore.has(key) || offer.price < byStore.get(key).price) byStore.set(key, offer);
  }
  const prices = realisticPrices([...byStore.values()]).sort((a, b) => a - b);
  if (prices.length < 2) return null;
  const minPrice = prices[0];
  const maxPrice = prices.length >= 3 ? Math.min(prices[1], median(prices)) : prices[1];
  const savings = maxPrice - minPrice;
  return { minPrice, maxPrice, savings, savingsPct: Math.round(savings / maxPrice * 100) };
}

async function getBestDeals() {
  const allProducts = await catalogRepository.getProducts();
  const products = allProducts
    .filter((product) => product.available && product.basePrice > 0)
    // El ahorro se mide solo entre tiendas con stock: comparar contra una
    // tienda agotada inflaba el descuento de la oferta.
    .map((product) => ({ product, offers: (product.offers ?? []).filter((offer) => offer.available) }))
    .filter(({ offers }) => offers.length > 1)
    .map(({ product, offers }) => {
      const savings = savingsForOffers(offers);
      return savings ? { product, ...savings } : null;
    })
    .filter(Boolean)
    .filter((deal) => Number.isFinite(deal.minPrice) && Number.isFinite(deal.maxPrice))
    .filter((deal) => deal.savings > 0 && deal.savingsPct <= MAX_REALISTIC_SAVINGS_PCT)
    .sort((first, second) => second.savings - first.savings || second.savingsPct - first.savingsPct);

  if (products.length) return products.slice(0, DEALS_POOL_SIZE);

  const fallback = allProducts
    .filter((product) => product.available && product.basePrice > 0)
    .sort((first, second) => (second.matchedStores || 0) - (first.matchedStores || 0) || first.basePrice - second.basePrice)
    .slice(0, DEALS_POOL_SIZE)
    .map((product) => ({
      product,
      minPrice: product.basePrice,
      maxPrice: product.basePrice,
      savings: 0,
      savingsPct: 0,
    }));

  return fallback;
}

module.exports = { getBestDeals, savingsForOffers };
