const { randomUUID } = require("node:crypto");
const { query } = require("../data/pgDatabase");
const seed = require("../data/dupes/seed.json");
const PREFIX = "dupe:";

// Una clave por relación, igual que afiliados. La semilla no escribe en PG;
// las ediciones y desactivaciones del admin prevalecen sobre ella.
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
  const now = new Date().toISOString();
  const saved = { ...entry, id: entry.id || randomUUID(), createdAt: entry.createdAt || now, updatedAt: now };
  await query("INSERT INTO app_metadata (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
    [PREFIX + saved.id, JSON.stringify(saved)]);
  return saved;
}

module.exports = { list, save };
