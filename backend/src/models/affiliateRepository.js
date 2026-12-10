const { randomUUID } = require("node:crypto");
const { query } = require("../data/pgDatabase");
const seed = require("../data/affiliates/mercado-libre.json");
const PREFIX = "meli_affiliate:";

// Una clave por enlace: actualizaciones concurrentes de distintos enlaces no
// se pisan. Reutiliza app_metadata y su respaldo local; no requiere migración.
async function list() {
  const { rows } = await query("SELECT key, value FROM app_metadata WHERE starts_with(key, $1)", [PREFIX]);
  const entries = new Map(seed.map(entry => [entry.id, { ...entry }]));
  for (const row of rows) {
    const entry = JSON.parse(row.value);
    entries.set(entry.id, entry);
  }
  return [...entries.values()];
}

async function save(entry) {
  const saved = { ...entry, id: entry.id || randomUUID() };
  await query("INSERT INTO app_metadata (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
    [PREFIX + saved.id, JSON.stringify(saved)]);
  return saved;
}

async function forProduct(product) {
  const ids = new Set([product.id, ...(product.aliases || [])]);
  return (await list()).filter(entry => entry.active && entry.productId && ids.has(entry.productId));
}

module.exports = { list, save, forProduct };
