const catalog = require("./catalogRepository");
const { comparisonsByIds } = require("./catalogSearch");
const repository = require("./dupeRepository");

function sharedNotes(original, dupe, notes) {
  // Ausencia de procedencia explícita tampoco prueba una nota curada.
  if (original.notesInferred !== false || dupe.notesInferred !== false) return [];
  const common = new Set((original.notes || []).filter(id => (dupe.notes || []).includes(id)));
  return notes.filter(note => common.has(note.id));
}

function currentPrice(comparison) {
  const offers = (comparison?.prices || []).filter(price => price.available !== false && Number.isFinite(price.price) && price.price > 0);
  return { minPrice: offers.length ? Math.min(...offers.map(price => price.price)) : null,
    stores: new Set(offers.map(price => price.storeId || price.storeName)).size };
}

async function forProduct(productId) {
  const [products, relations, notes] = await Promise.all([catalog.getProducts(), repository.list(), catalog.getOlfactoryNotes()]);
  const byId = new Map();
  for (const product of products) for (const id of [product.id, ...(product.aliases || [])]) byId.set(id, product);
  const product = byId.get(productId);
  if (!product) return null;
  const pairs = relations.filter(row => row.active).map(row => ({ row, original: byId.get(row.originalProductId), dupe: byId.get(row.dupeProductId) }))
    .filter(({ original, dupe }) => original && dupe && original.id !== dupe.id && (original.id === product.id || dupe.id === product.id));
  const ids = [...new Set(pairs.flatMap(({ original, dupe }) => [original.id, dupe.id]))];
  const comparisons = ids.length ? await comparisonsByIds(ids) : [];
  const prices = new Map(comparisons.map(item => [item.product.id, currentPrice(item)]));
  const catalogProducts = new Map(comparisons.map(item => [item.product.id, item.product]));
  const result = { productId: product.id, inspirations: [], alternatives: [] };
  const seen = new Set();
  for (const { row, original, dupe } of pairs) {
    // Sólo fichas vigentes del índice público; los perfiles base pueden existir
    // en el catálogo interno sin tener una URL pública utilizable.
    if (!prices.has(original.id) || !prices.has(dupe.id)) continue;
    const key = `${original.id}:${dupe.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const dupePrice = prices.get(dupe.id);
    if (!dupePrice?.minPrice) continue;
    const originalPrice = prices.get(original.id) || { minPrice: null, stores: 0 };
    const isOriginal = original.id === product.id;
    const target = isOriginal ? dupe : original;
    const catalogProduct = catalogProducts.get(target.id);
    const price = isOriginal ? dupePrice : originalPrice;
    const savings = originalPrice.minPrice ? Math.max(0, originalPrice.minPrice - dupePrice.minPrice) : null;
    const item = { id: row.id, product: { id: target.id, name: target.name, brand: target.brand, unit: target.unit,
      imageUrl: catalogProduct?.imageUrl ?? null, imageUrls: catalogProduct?.imageUrls ?? [] },
      source: row.verified ? "verificado" : "tienda", verified: row.verified,
      sharedNotes: sharedNotes(original, dupe, notes), ...price, savings };
    result[isOriginal ? "alternatives" : "inspirations"].push(item);
  }
  for (const entries of [result.alternatives, result.inspirations]) entries.sort((a, b) => (a.minPrice ?? Infinity) - (b.minPrice ?? Infinity) || a.product.name.localeCompare(b.product.name));
  return result;
}

module.exports = { forProduct, sharedNotes, currentPrice };
