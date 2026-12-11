const { createHash } = require("node:crypto");
const database = require("../data/pgDatabase");

// Row locks serialize across Render processes; the queue also protects the local fallback.
const queues = new Map();
const ACCOUNT_PREFIX = "login-security:";
const LOG_KEY = "login-failures";
const MAX_EVENTS = 500;

async function mutate(key, initial, action) {
  const previous = queues.get(key) || Promise.resolve();
  const operation = previous.catch(() => undefined).then(() => database.transaction(async query => {
    await query("INSERT INTO app_metadata (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING", [key, JSON.stringify(initial)]);
    const result = await query("SELECT value FROM app_metadata WHERE key = $1 FOR UPDATE", [key]);
    const state = JSON.parse(result.rows[0].value);
    const value = await action(state);
    await query("INSERT INTO app_metadata (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [key, JSON.stringify(state)]);
    return value;
  }));
  queues.set(key, operation);
  try { return await operation; }
  finally { if (queues.get(key) === operation) queues.delete(key); }
}

function withAccount(email, action) {
  const key = ACCOUNT_PREFIX + createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
  return mutate(key, { password: {}, totp: {}, challengeVersion: 0 }, action);
}

function recordFailure(email, ip, reason) {
  return mutate(LOG_KEY, { events: [] }, state => {
    state.events.unshift({ timestamp: new Date().toISOString(), email, ip: ip || "desconocida", reason });
    state.events = state.events.slice(0, MAX_EVENTS);
  });
}

async function failedAttempts() {
  const result = await database.query("SELECT value FROM app_metadata WHERE key = $1", [LOG_KEY]);
  return result.rows.length ? JSON.parse(result.rows[0].value).events : [];
}

module.exports = { withAccount, recordFailure, failedAttempts, MAX_EVENTS };
