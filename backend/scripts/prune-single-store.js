/**
 * Borra de la base los perfumes que no están en 2 o más tiendas (no tienen
 * comparación), junto con su historial de precios.
 *
 *   npm run db:prune            -> sólo muestra cuántos se borrarían por tienda
 *   npm run db:prune -- --apply -> los borra y deja la base más liviana
 *
 * Los perfumes borrados quedan como una lista mínima (sku, marca, nombre y
 * presentación, en gzip) en catalog_singles. Así, si mañana otra tienda empieza
 * a vender uno de ellos, su sincronización lo empareja y lo vuelve a guardar.
 * Las sincronizaciones ya aplican este mismo filtro (CATALOG_MIN_STORES, 2 por
 * defecto): este script limpia lo que se guardó antes de que existiera.
 *
 * Usa DATABASE_URL (backend/.env o variable de entorno).
 */
require("dotenv").config();

const apply = process.argv.includes("--apply");
if (!process.env.DATABASE_URL) {
  console.error("Falta DATABASE_URL.");
  process.exit(1);
}

const { query } = require("../src/data/pgDatabase");
const { listCatalogProducts, readCatalogSingles, pruneStoreProducts } = require("../src/data/catalogDatabase");
const { CATALOG_SOURCES } = require("../src/models/catalogRepository");
const { comparableProducts, mergeRows } = require("../src/models/catalogPrune");
const { catalogMinStores } = require("../src/config/env");

async function tableSizes(title) {
  const { rows } = await query(`
    SELECT c.relname AS tabla, pg_size_pretty(pg_total_relation_size(c.oid)) AS total,
      c.reltuples::bigint AS filas_aprox
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname IN ('scraped_products', 'price_history', 'catalog_snapshots', 'catalog_singles')
    ORDER BY pg_total_relation_size(c.oid) DESC`);
  const { rows: [db] } = await query("SELECT pg_size_pretty(pg_database_size(current_database())) AS size");
  console.log(`\n${title}: base completa ${db.size}`);
  console.table(rows);
}

async function main() {
  const minStores = Math.max(2, catalogMinStores);
  await tableSizes("Antes");

  // Se leen las filas directamente (no el snapshot): el snapshot que se vuelve
  // a escribir tiene que ser exactamente lo que queda en la tabla.
  const stored = new Map();
  for (const source of CATALOG_SOURCES) stored.set(source, await listCatalogProducts(source));
  const singles = await readCatalogSingles();
  const comparable = await comparableProducts(mergeRows(stored, singles), minStores);

  const plan = CATALOG_SOURCES.map((source) => {
    const rows = stored.get(source);
    const kept = rows.filter((row) => comparable.has(row));
    const removed = rows.filter((row) => !comparable.has(row));
    // La lista de la tienda suma lo que se borra ahora a lo que ya tenía, sin
    // los que ahora sí se emparejaron (vuelven al guardarse en su próxima sync).
    const removedSkus = new Set(removed.map((row) => String(row.sku)));
    const previous = (singles.get(source) || []).filter((row) => !comparable.has(row) && !removedSkus.has(String(row.sku)));
    return { source, rows, kept, removed, singles: [...removed, ...previous] };
  });

  console.log(`\nPerfumes que se conservan: en ${minStores} o más tiendas`);
  console.table(plan.map(({ source, rows, kept, removed }) => ({
    tienda: source, guardados: rows.length, conservar: kept.length, borrar: removed.length,
  })));
  const total = plan.reduce((sum, item) => sum + item.removed.length, 0);
  console.log(`Total a borrar: ${total} de ${plan.reduce((sum, item) => sum + item.rows.length, 0)} filas.`);

  if (!apply) {
    console.log("\nSólo lectura. Ejecuta con --apply para borrar.");
    return;
  }
  if (!plan.some((item) => item.kept.length)) {
    throw new Error("Ninguna tienda tiene perfumes comparables; no se borra nada por seguridad.");
  }

  for (const item of plan) {
    if (!item.removed.length) continue;
    const deleted = await pruneStoreProducts(item.source, item.kept, item.removed, item.singles);
    console.log(`✔ ${item.source}: ${deleted} borrados, ${item.kept.length} quedan`);
  }
  // Marca el espacio liberado como reutilizable y actualiza las estadísticas.
  await query("VACUUM (ANALYZE) scraped_products");
  await query("VACUUM (ANALYZE) price_history");
  await tableSizes("Después");
  console.log("\nEl backend recarga el catálogo solo (revisa la huella de cada tienda cada CATALOG_REVALIDATE_MS).");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("La limpieza falló:", error.message);
    process.exit(1);
  });
