"use strict";

// Keeps the database down to the perfumes the site can compare: the ones sold
// by at least `minStores` stores. The rest of each store is kept only as a
// compact list (catalog_singles) so later syncs of other stores still see it;
// otherwise a perfume that every store drops on its own would never be paired.

const { groupScrapedProducts, CATALOG_SOURCES } = require("./catalogRepository");

const KEY = Symbol("catalogPruneKey");

// Products of `sources` in CATALOG_SOURCES order, which is the order the
// catalog groups them in, so the split matches what the site would show.
function inCatalogOrder(rowsBySource) {
  const order = [...CATALOG_SOURCES, ...[...rowsBySource.keys()].filter((source) => !CATALOG_SOURCES.includes(source))];
  return order.flatMap((source) => rowsBySource.get(source) || []);
}

/**
 * Groups every product and says which ones belong to a perfume sold by at
 * least minStores stores.
 *
 * @param {Map<string, object[]>} rowsBySource products of each store
 * @returns {Promise<Set<object>>} the input objects that are comparable
 */
async function comparableProducts(rowsBySource, minStores = 2) {
  const tagged = inCatalogOrder(rowsBySource).map((product) => ({ ...product, [KEY]: product }));
  const groups = await groupScrapedProducts(tagged);
  const comparable = new Set();
  for (const group of groups) {
    if (group.length < minStores) continue;
    for (const { product } of group) comparable.add(product[KEY]);
  }
  return comparable;
}

/**
 * Splits one store's freshly scraped products into the ones to store and the
 * single-store ones. `others` holds what the other stores have: their stored
 * rows and their catalog_singles entries.
 */
async function splitStoreProducts(source, products, others, minStores = 2) {
  if (minStores <= 1) return { keep: products, singles: [] };
  const rowsBySource = new Map();
  for (const [otherSource, rows] of others) {
    if (otherSource !== source) rowsBySource.set(otherSource, rows);
  }
  rowsBySource.set(source, products);
  const comparable = await comparableProducts(rowsBySource, minStores);
  const keep = [];
  const singles = [];
  for (const product of products) (comparable.has(product) ? keep : singles).push(product);
  return { keep, singles };
}

// Stored rows plus catalog_singles of every store, as one Map per store.
function mergeRows(stored, singles) {
  const merged = new Map();
  for (const source of new Set([...stored.keys(), ...singles.keys()])) {
    merged.set(source, [...(stored.get(source) || []), ...(singles.get(source) || [])]);
  }
  return merged;
}

module.exports = { comparableProducts, splitStoreProducts, mergeRows };
