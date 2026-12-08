const env = require("../config/env");
const { query } = require("../data/pgDatabase");
const catalogRepository = require("../models/catalogRepository");
const { listLatestJobs } = require("./catalogSyncJob");
const { getSchedulerStatus } = require("./scraperScheduler");
const platformUsage = require("./platformUsage");

const startedAt = new Date().toISOString();
// A forced refresh still waits this long between provider calls, so a stuck
// refresh button cannot hit their rate limits.
const MIN_FORCED_REFRESH_MS = 60 * 1000;

const providerCache = new Map();

function cached(name, load, { force = false } = {}) {
  const entry = providerCache.get(name);
  const age = entry ? Date.now() - entry.at : Infinity;
  if (entry && (age < env.health.cacheTtlMs) && !(force && age >= MIN_FORCED_REFRESH_MS)) return entry.promise;
  const promise = load().then((result) => ({ ...result, checkedAt: new Date().toISOString() }));
  const next = { at: Date.now(), promise };
  providerCache.set(name, next);
  promise.catch(() => { if (providerCache.get(name) === next) providerCache.delete(name); });
  return promise;
}

function runtimeStatus() {
  const memory = process.memoryUsage();
  return {
    status: "ok",
    startedAt,
    uptimeSec: Math.round(process.uptime()),
    memory: { rssMb: Math.round(memory.rss / 1e6), heapUsedMb: Math.round(memory.heapUsed / 1e6) },
    node: process.version,
    commit: env.health.render.commit || null,
    branch: env.health.render.branch || null,
  };
}

// The admin check (requireAdmin) already reads the users table, so the
// compute is awake by the time this runs: the ping measures latency without
// waking anything. The compute state from Neon's API is informational.
async function databaseStatus(computeState) {
  const started = Date.now();
  try {
    await query("SELECT 1");
    return { status: "ok", latencyMs: Date.now() - started, computeState: computeState?.state || null, lastActiveAt: computeState?.lastActiveAt || null };
  } catch {
    return { status: "down", latencyMs: null, computeState: computeState?.state || null, lastActiveAt: computeState?.lastActiveAt || null, error: "No se pudo consultar la base de datos" };
  }
}

async function getHealth({ force = false } = {}) {
  const { neon, render, vercel, requestTimeoutMs } = env.health;
  const options = { timeoutMs: requestTimeoutMs };
  const [computeState, neonResult, renderResult, vercelResult] = await Promise.all([
    platformUsage.neonComputeState(neon, options),
    cached("neon", () => platformUsage.neonUsage(neon, options), { force }),
    cached("render", () => platformUsage.renderUsage(render, options), { force }),
    cached("vercel", () => platformUsage.vercelUsage(vercel, options), { force }),
  ]);
  return {
    checkedAt: new Date().toISOString(),
    backend: runtimeStatus(),
    database: await databaseStatus(computeState),
    catalog: catalogRepository.getCatalogStatus(),
    scheduler: getSchedulerStatus(),
    syncJobs: listLatestJobs(),
    providers: { neon: neonResult, render: renderResult, vercel: vercelResult },
  };
}

function clearHealthCache() {
  providerCache.clear();
}

module.exports = { getHealth, clearHealthCache };
