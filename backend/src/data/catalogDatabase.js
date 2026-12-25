const { promisify } = require("util");
const zlib = require("zlib");
const { query, transaction } = require("./pgDatabase");
const { priceHistoryRetentionDays } = require("../config/env");
const { normalizePrices } = require('../models/ownOffers');

const gzip = promisify(zlib.gzip);
const gunzip = promisify(zlib.gunzip);

async function upsertProduct(product, run = query) {
  return upsertProducts([product], run);
}

// raw_json sólo guarda lo que el catálogo lee (mockPrice). Guardar el JSON
// completo de cada tienda inflaba la base sin usarse en ninguna parte.
function storedRaw(raw) {
  return raw?.mockPrice ? { mockPrice: true } : {};
}

// Se guarda acotada: alcanza para mostrarla y para buscar notas mencionadas
// por la propia tienda, sin inflar la base con HTML completo de cada ficha.
const MAX_DESCRIPTION_LENGTH = 600;
function storedDescription(description) {
  const text = typeof description === "string" ? description.trim() : "";
  if (!text) return null;
  return text.length > MAX_DESCRIPTION_LENGTH ? `${text.slice(0, MAX_DESCRIPTION_LENGTH).trimEnd()}…` : text;
}

const BATCH_SIZE = 250;
function placeholders(count, width) {
  return Array.from({ length: count }, (_, row) =>
    `(${Array.from({ length: width }, (_, col) => `$${row * width + col + 1}`).join(', ')})`
  ).join(', ');
}

async function upsertProducts(products, run, now = new Date().toISOString()) {
  
  await run(
    `INSERT INTO scraped_products (
      source, sku, brand, name, price, currency, presentation, image_url,
      available, product_url, description, raw_json, first_seen_at, last_seen_at
    ) VALUES ${placeholders(products.length, 14)}
    ON CONFLICT (source, sku) DO UPDATE SET
      brand = EXCLUDED.brand,
      name = EXCLUDED.name,
      price = EXCLUDED.price,
      currency = EXCLUDED.currency,
      presentation = EXCLUDED.presentation,
      image_url = EXCLUDED.image_url,
      available = EXCLUDED.available,
      product_url = EXCLUDED.product_url,
      description = EXCLUDED.description,
      raw_json = EXCLUDED.raw_json,
      last_seen_at = EXCLUDED.last_seen_at`,
    products.flatMap(product => [
      product.source,
      product.sku,
      product.brand || null,
      product.name,
      product.price ?? null,
      product.currency || "CLP",
      product.presentation || null,
      product.imageUrl || null,
      Boolean(product.available),
      product.url,
      storedDescription(product.description),
      JSON.stringify(storedRaw(product.raw)),
      now,
      now,
    ])
  );

  // Preserve explicit references without retaining the stores' bulky raw payloads.
  await run(`UPDATE scraped_products p SET list_price=x.list_price,price_origin=x.price_origin,
    price_condition=x.price_condition,list_price_verified=x.list_price_verified
    FROM jsonb_to_recordset($1::jsonb) AS x(source text,sku text,list_price integer,
      price_origin text,price_condition text,list_price_verified boolean)
    WHERE p.source=x.source AND p.sku=x.sku`,
  [JSON.stringify(products.map(p => ({ source: p.source, sku: String(p.sku), ...normalizePrices(p) })))]);

  // price_history guarda un precio por producto y día (el último de ese día).
  // Antes también se guardaba cada sincronización en price_observations, pero
  // ninguna vista usaba más de un precio diario y multiplicaba el tamaño.
  const priced = products.filter(product => product.price > 0 && !product.raw?.mockPrice);
  if (priced.length) {
    await run(
      `INSERT INTO price_history (source, sku, observed_on, price, currency, available, observed_at)
       VALUES ${placeholders(priced.length, 7)}
       ON CONFLICT (source, sku, observed_on) DO UPDATE SET
         price = EXCLUDED.price,
         currency = EXCLUDED.currency,
         available = EXCLUDED.available,
         observed_at = EXCLUDED.observed_at`,
      priced.flatMap(product => [product.source, product.sku, now.slice(0, 10), product.price, product.currency || "CLP", Boolean(product.available), now])
    );
  }
}

async function listPriceHistory(source, sku, days = priceHistoryRetentionDays) {
  const result = await query(
    `SELECT source, sku, observed_on::text AS date, price, currency, available,
      observed_at AS "observedAt"
     FROM price_history WHERE source = $1 AND sku = $2
       AND observed_on >= CURRENT_DATE - $3::integer
     ORDER BY observed_on ASC`,
    [source, sku, days]
  );
  return result.rows.map((row) => ({
    ...row,
    date: row.date || row.observed_on,
    price: Number(row.price),
    available: Boolean(row.available),
  }));
}

// Precio de referencia por oferta para detectar bajas históricas: mediana y
// mínimo del último precio de cada día, excluyendo los días más recientes para
// que la propia rebaja no contamine la referencia.
async function listPriceStats({ days = priceHistoryRetentionDays, excludeRecentDays = 3, minDays = 7, maxPrice = 3000000 } = {}) {
  const result = await query(
    `WITH daily AS (
       SELECT source, sku, observed_on, price
       FROM price_history
       WHERE observed_on >= CURRENT_DATE - $1::integer
         AND observed_on < CURRENT_DATE - $2::integer
         AND price < $4::integer
     )
     SELECT source, sku,
       PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY price) AS "refPrice",
       MIN(price) AS "minPrice",
       COUNT(*)::integer AS days
     FROM daily
     GROUP BY source, sku
     HAVING COUNT(*) >= $3::integer`,
    [days, excludeRecentDays, minDays, maxPrice]
  );
  return result.rows.map((row) => ({
    source: row.source,
    sku: row.sku,
    refPrice: Math.round(Number(row.refPrice)),
    minPrice: Number(row.minPrice),
    days: Number(row.days),
  }));
}

// listPriceStats() restricted to offers whose current price could be a drop.
// computePriceDrops() only keeps offers 5-80 % below their reference price;
// the margins here are slightly wider so rounding never drops a valid offer,
// and the JS filter stays the source of truth. ~900 rows instead of ~22,000.
async function listPriceDropCandidates({ days = priceHistoryRetentionDays, excludeRecentDays = 3, minDays = 7, maxPrice = 3000000 } = {}) {
  const result = await query(
    `WITH daily AS (
       SELECT source, sku, observed_on, price
       FROM price_history
       WHERE observed_on >= CURRENT_DATE - $1::integer
         AND observed_on < CURRENT_DATE - $2::integer
         AND price < $4::integer
     ), stats AS (
       SELECT source, sku,
         PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY price) AS "refPrice",
         MIN(price) AS "minPrice",
         COUNT(*)::integer AS days
       FROM daily
       GROUP BY source, sku
       HAVING COUNT(*) >= $3::integer
     )
     SELECT stats.source, stats.sku, stats."refPrice", stats."minPrice", stats.days
     FROM stats
     JOIN scraped_products current ON current.source = stats.source AND current.sku = stats.sku
     WHERE current.available
       AND current.price > 0
       AND current.price < $4::integer
       AND current.price <= stats."refPrice" * 0.96
       AND current.price >= stats."refPrice" * 0.19`,
    [days, excludeRecentDays, minDays, maxPrice]
  );
  return result.rows.map((row) => ({
    source: row.source,
    sku: row.sku,
    refPrice: Math.round(Number(row.refPrice)),
    minPrice: Number(row.minPrice),
    days: Number(row.days),
  }));
}

async function listProducts(source, limit = 10000) {
  const result = await query(
    `SELECT source, sku, brand, name, price, currency, presentation,
      image_url AS "imageUrl",
      available, product_url AS url, description, raw_json AS "rawJson", first_seen_at AS "firstSeenAt",
      last_seen_at AS "lastSeenAt"
      FROM scraped_products WHERE source = $1 ORDER BY last_seen_at DESC LIMIT $2`,
    [source, limit]
  );

  return result.rows.map((product) => {
    let raw = {};
    if (product.rawJson) {
      raw = typeof product.rawJson === "string" ? JSON.parse(product.rawJson) : product.rawJson;
    }
    const { rawJson, ...rest } = product;
    return { ...rest, raw, available: Boolean(product.available) };
  });
}

// Same rows and order as listProducts(), but only the columns the merged
// catalog reads. currency, first_seen_at, last_seen_at and the full raw_json
// were downloaded on every catalog rebuild without being used (~1.5 MB of
// ~15 MB per full load). raw_json only ever stores { mockPrice: true } or {},
// so a boolean is enough to rebuild the same `raw` object.
async function listCatalogProducts(source, limit = 10000) {
  const result = await query(
    `SELECT source, sku, brand, name, price, presentation,
      image_url AS "imageUrl", available, product_url AS url, description,
      COALESCE((raw_json->>'mockPrice')::boolean, false) AS "mockPrice"
      FROM scraped_products WHERE source = $1
      ORDER BY last_seen_at DESC, sku COLLATE "C" ASC LIMIT $2`,
    [source, limit]
  );
  return result.rows.map(({ mockPrice, ...product }) => ({
    ...product,
    raw: mockPrice ? { mockPrice: true } : {},
    available: Boolean(product.available),
  }));
}

// A few bytes per store that change whenever its rows change: every write
// path (replaceProducts, upsertProduct) sets last_seen_at to the write time,
// and deletions only happen inside replaceProducts, which also inserts. Lets
// the catalog cache notice writes made by another process (scripts/sync-store.js)
// without downloading the catalog again. Epoch microseconds keep it independent
// of the session time zone.
const FINGERPRINT_SQL = `COUNT(*)::text || '|' || COALESCE((EXTRACT(EPOCH FROM MAX(last_seen_at)) * 1000000)::bigint::text, '')`;

async function listCatalogFingerprints() {
  const result = await query(
    `SELECT source, ${FINGERPRINT_SQL} AS fingerprint FROM scraped_products GROUP BY source`
  );
  return new Map(result.rows.map((row) => [row.source, row.fingerprint]));
}

// The row listCatalogProducts() would return for a product saved by
// upsertProducts(): same transformations, so a snapshot built from the
// products just written equals what the database would send back.
function catalogRow(product) {
  return {
    source: product.source,
    sku: product.sku,
    brand: product.brand || null,
    name: product.name,
    price: product.price == null ? null : Number(product.price),
    presentation: product.presentation || null,
    imageUrl: product.imageUrl || null,
    available: Boolean(product.available),
    url: product.url,
    description: storedDescription(product.description),
    raw: storedRaw(product.raw),
  };
}

// Snapshot rows travel gzipped. bytea in pg's default text mode is hex (2x
// the size) and pg's binary mode decodes the bytes as UTF-8, corrupting them,
// so the server sends base64 without line breaks (1.33x). Returns null when
// there is no snapshot for that exact fingerprint, so the caller falls back to
// the real rows.
async function readCatalogSnapshot(source, fingerprint) {
  const result = await query(
    `SELECT translate(encode(rows_gz, 'base64'), E'\\n', '') AS rows_gz
     FROM catalog_snapshots WHERE source = $1 AND fingerprint = $2`,
    [source, fingerprint]
  );
  const payload = result.rows?.[0]?.rows_gz;
  if (!payload) return null;
  return JSON.parse((await gunzip(Buffer.from(payload, "base64"))).toString("utf8"));
}

async function compressRows(rows) {
  return gzip(Buffer.from(JSON.stringify(rows), "utf8"), { level: 9 });
}

async function writeCatalogSnapshot(source, fingerprint, rows, run = query) {
  const payload = await compressRows(rows);
  await run(
    `INSERT INTO catalog_snapshots (source, fingerprint, rows_gz, updated_at)
     VALUES ($1, $2, $3, now())
     ON CONFLICT (source) DO UPDATE SET fingerprint = EXCLUDED.fingerprint, rows_gz = EXCLUDED.rows_gz, updated_at = EXCLUDED.updated_at`,
    [source, fingerprint, payload]
  );
  return payload.length;
}

// What catalog_singles keeps of each perfume: just enough for productSignature().
function singleRow(product) {
  return {
    sku: String(product.sku),
    brand: product.brand || null,
    name: product.name,
    presentation: product.presentation || null,
  };
}

// Map source -> compact rows of every store's single-store perfumes.
async function readCatalogSingles() {
  const result = await query(
    `SELECT source, translate(encode(rows_gz, 'base64'), E'\\n', '') AS rows_gz FROM catalog_singles`
  );
  const singles = new Map();
  for (const row of result.rows || []) {
    if (!row.rows_gz) continue;
    const rows = JSON.parse((await gunzip(Buffer.from(row.rows_gz, "base64"))).toString("utf8"));
    singles.set(row.source, rows.map((item) => ({ ...item, source: row.source })));
  }
  return singles;
}

async function writeCatalogSingles(source, products, run = query) {
  const rows = products.map(singleRow);
  const payload = await compressRows(rows);
  await run(
    `INSERT INTO catalog_singles (source, item_count, rows_gz, updated_at)
     VALUES ($1, $2, $3, now())
     ON CONFLICT (source) DO UPDATE SET item_count = EXCLUDED.item_count, rows_gz = EXCLUDED.rows_gz, updated_at = EXCLUDED.updated_at`,
    [source, rows.length, payload]
  );
  return payload.length;
}

// Price history of perfumes that are no longer stored. The column order keeps
// this from matching the memory fallback's retention DELETE.
async function deletePriceHistoryFor(source, skus, run = query) {
  if (!skus.length) return 0;
  const result = await run(
    `DELETE FROM price_history WHERE sku = ANY($2::text[]) AND source = $1`,
    [source, skus.map(String)]
  );
  return result.rowCount || 0;
}

// Cleaner: removes one store's single-store perfumes from scraped_products
// (and their price history), stores them in catalog_singles and rewrites the
// store's snapshot with the rows that remain, all in one transaction.
// keptRows must be the store's current catalog rows (listCatalogProducts()
// order) minus the removed ones, so the snapshot stays exact.
async function pruneStoreProducts(source, keptRows, removedProducts, singles = removedProducts) {
  const skus = removedProducts.map((product) => String(product.sku));
  const snapshot = keptRows.length ? await compressRows(keptRows) : null;
  return transaction(async (run) => {
    let deleted = 0;
    for (let offset = 0; offset < skus.length; offset += 1000) {
      const batch = skus.slice(offset, offset + 1000);
      const result = await run(
        `DELETE FROM scraped_products WHERE sku = ANY($2::text[]) AND source = $1`,
        [source, batch]
      );
      deleted += result.rowCount || 0;
      await deletePriceHistoryFor(source, batch, run);
    }
    await writeCatalogSingles(source, singles, run);
    if (snapshot) {
      await run(
        `INSERT INTO catalog_snapshots (source, fingerprint, rows_gz, updated_at)
         SELECT $1::text, ${FINGERPRINT_SQL}, $2::bytea, now() FROM scraped_products WHERE source = $1::text
         ON CONFLICT (source) DO UPDATE SET fingerprint = EXCLUDED.fingerprint, rows_gz = EXCLUDED.rows_gz, updated_at = EXCLUDED.updated_at`,
        [source, snapshot]
      );
    } else {
      await run("DELETE FROM catalog_snapshots WHERE source = $1", [source]);
    }
    return deleted;
  });
}

// singles: perfumes of this store that were left out of `products` because no
// other store sells them. They replace the store's catalog_singles entry in
// the same transaction, and their price history is dropped. Without it the
// store's catalog_singles entry is left as it was.
async function replaceProducts(source, products, { singles } = {}) {
  if (!source || products.some((product) => product.source !== source)) {
    throw new Error("La fuente de los productos no coincide con el catálogo a reemplazar.");
  }
  // A full sync writes every row with the same timestamp, so the catalog reads
  // them back ordered by sku (byte order, COLLATE "C"). The snapshot holds
  // exactly those rows in that order, so reloading this store does not need to
  // download it back.
  const now = new Date().toISOString();
  let snapshot = null;
  if (products.length) try {
    const rows = products.map(catalogRow).sort((a, b) => Buffer.compare(Buffer.from(String(a.sku)), Buffer.from(String(b.sku))));
    snapshot = await compressRows(rows);
    console.info(`[catalog-snapshot] ${source}: ${rows.length} filas, ${Buffer.byteLength(JSON.stringify(rows))} B -> ${snapshot.length} B gzip`);
  } catch (error) {
    console.warn(`[catalog-snapshot] No se pudo comprimir ${source}:`, error.message);
  }
  // Borrar e insertar en una sola transacción: si el proceso se corta a mitad
  // de camino se conserva el catálogo anterior en vez de quedar a medias.
  await transaction(async (run) => {
    await run("DELETE FROM scraped_products WHERE source = $1", [source]);
    for (let offset = 0; offset < products.length; offset += BATCH_SIZE) {
      await upsertProducts(products.slice(offset, offset + BATCH_SIZE), run, now);
    }
    if (!snapshot) return;
    // Same transaction: the fingerprint is computed from the rows just written.
    // A savepoint keeps a snapshot failure from undoing the sync itself.
    await run("SAVEPOINT catalog_snapshot");
    try {
      await run(
        `INSERT INTO catalog_snapshots (source, fingerprint, rows_gz, updated_at)
         SELECT $1::text, ${FINGERPRINT_SQL}, $2::bytea, now() FROM scraped_products WHERE source = $1::text
         ON CONFLICT (source) DO UPDATE SET fingerprint = EXCLUDED.fingerprint, rows_gz = EXCLUDED.rows_gz, updated_at = EXCLUDED.updated_at`,
        [source, snapshot]
      );
      await run("RELEASE SAVEPOINT catalog_snapshot");
    } catch (error) {
      console.warn(`[catalog-snapshot] No se pudo guardar ${source}:`, error.message);
      await run("ROLLBACK TO SAVEPOINT catalog_snapshot");
    }
    if (singles) {
      await writeCatalogSingles(source, singles, run);
      const skus = singles.map((product) => String(product.sku));
      for (let offset = 0; offset < skus.length; offset += 1000) {
        await deletePriceHistoryFor(source, skus.slice(offset, offset + 1000), run);
      }
    }
  });
  // Cada sincronización completa recorta el historial de su tienda: sólo se
  // conservan los últimos días configurados para no saturar la base.
  try {
    await purgePriceHistory(source);
  } catch (error) {
    console.error(`[price-history] No se pudo recortar el historial de ${source}:`, error.message);
  }
}

async function purgePriceHistory(source, days = priceHistoryRetentionDays) {
  const result = await query(
    `DELETE FROM price_history WHERE source = $1 AND observed_on < CURRENT_DATE - $2::integer`,
    [source, days]
  );
  return result.rowCount || 0;
}

module.exports = { readCatalogSingles, writeCatalogSingles, pruneStoreProducts, upsertProduct, listProducts, listCatalogProducts, listCatalogFingerprints, readCatalogSnapshot, writeCatalogSnapshot, catalogRow, replaceProducts, listPriceHistory, listPriceStats, listPriceDropCandidates, purgePriceHistory };
