const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

function stubModule(relativePath, exports) {
  const file = require.resolve(path.join(__dirname, "..", relativePath));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
}

const { neonUsage, renderUsage, vercelUsage, parseCharges, sumBandwidthBytes } = require("../src/services/platformUsage");

const requests = [];
function mockFetch(routes) {
  global.fetch = async (url, options) => {
    requests.push({ url: String(url), auth: options?.headers?.Authorization });
    const route = routes.find(([pattern]) => pattern.test(String(url)));
    if (!route) return new Response("not found", { status: 404 });
    const [, status, body] = route;
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  };
}

test("providers without a token report not configured and make no request", async () => {
  requests.length = 0;
  mockFetch([]);
  assert.deepEqual(await neonUsage({ apiKey: "", projectId: "p" }), { configured: false });
  assert.deepEqual(await renderUsage({ apiKey: "", serviceId: "s" }), { configured: false });
  assert.deepEqual(await vercelUsage({ token: "", projectId: "p" }), { configured: false });
  assert.equal(requests.length, 0);
});

test("neon usage maps the free plan counters", async () => {
  mockFetch([
    [/\/projects\/p1$/, 200, { project: {
      data_transfer_bytes: 2.5e9, compute_time_seconds: 36000, active_time_seconds: 144000,
      branch_logical_size_limit_bytes: 1073741824, consumption_period_start: "2026-12-01T00:00:00Z",
      consumption_period_end: "2027-01-01T00:00:00Z", owner: { subscription_type: "free_v3" }, region_id: "aws-us-west-2",
    } }],
    [/\/projects\/p1\/branches$/, 200, { branches: [{ logical_size: 100e6 }, { logical_size: 20e6 }] }],
  ]);
  const usage = await neonUsage({ apiKey: "k", projectId: "p1", transferLimitBytes: 5e9, computeLimitHours: 100 });
  assert.equal(usage.ok, true);
  assert.equal(usage.plan, "free_v3");
  assert.deepEqual(usage.transfer, { usedBytes: 2.5e9, limitBytes: 5e9 });
  assert.equal(usage.compute.usedHours, 10);
  assert.equal(usage.compute.limitHours, 100);
  assert.deepEqual(usage.storage, { usedBytes: 120e6, limitBytes: 1073741824 });
});

test("a rejected token is reported without leaking the body", async () => {
  mockFetch([[/console\.neon\.tech/, 401, "secret details from provider"]]);
  const usage = await neonUsage({ apiKey: "k", projectId: "p1" });
  assert.equal(usage.ok, false);
  assert.match(usage.error, /HTTP 401/);
  assert.doesNotMatch(usage.error, /secret/);
});

test("render usage keeps working when the bandwidth metric fails", async () => {
  mockFetch([
    [/\/services\/srv-1$/, 200, { name: "backend", suspended: "not_suspended", suspenders: [], serviceDetails: { plan: "free", region: "oregon" } }],
    [/\/services\/srv-1\/deploys/, 200, [{ deploy: { status: "live", commit: { id: "abc123", message: "Fix\nbody" }, finishedAt: "2026-12-08T00:00:00Z" } }]],
    [/\/metrics\/bandwidth/, 500, {}],
  ]);
  const usage = await renderUsage({ apiKey: "k", serviceId: "srv-1", instanceHoursLimit: 750 });
  assert.equal(usage.ok, true);
  assert.equal(usage.suspended, false);
  assert.deepEqual(usage.deploy, { status: "live", commit: "abc123", message: "Fix", finishedAt: "2026-12-08T00:00:00Z" });
  assert.match(usage.bandwidth.error, /HTTP 500/);
});

test("bandwidth series are summed in bytes", () => {
  assert.equal(sumBandwidthBytes([{ unit: "MB", values: [{ value: 1.5 }, { value: 2.5 }] }, { unit: "GB", values: [{ value: 1 }] }]), 4e6 + 1e9);
  assert.equal(sumBandwidthBytes(null), 0);
});

test("vercel charges are totalled per service and matched to Hobby limits", () => {
  const jsonl = [
    { ChargeCategory: "Usage", ServiceName: "Fast Data Transfer", ConsumedQuantity: "1.5", ConsumedUnit: "GB", BilledCost: "0" },
    { ChargeCategory: "Usage", ServiceName: "Fast Data Transfer", ConsumedQuantity: "2.5", ConsumedUnit: "GB", BilledCost: "0" },
    { ChargeCategory: "Usage", ServiceName: "Edge Requests", ConsumedQuantity: "250000", ConsumedUnit: "Requests", BilledCost: "0" },
    { ChargeCategory: "Tax", ServiceName: "Tax", ConsumedQuantity: null },
  ].map((row) => JSON.stringify(row)).join("\n") + "\nnot json\n";
  const items = parseCharges(jsonl);
  const transfer = items.find((item) => item.name === "Fast Data Transfer");
  assert.equal(transfer.used, 4);
  assert.equal(transfer.limit, 100);
  assert.equal(items.find((item) => item.name === "Edge Requests").limit, 1000000);
  assert.equal(items.length, 2);
});

test("health report combines runtime, catalog and cached provider data", async () => {
  process.env.NEON_API_KEY = "neon-secret";
  process.env.NEON_PROJECT_ID = "p1";
  delete require.cache[require.resolve("../src/config/env")];
  const queries = [];
  stubModule("src/data/pgDatabase", { query: async (sql) => { queries.push(sql); return { rows: [] }; } });
  stubModule("src/models/catalogRepository", { getCatalogStatus: () => ({ cached: true, products: 10, stores: [] }) });
  stubModule("src/services/catalogSyncJob", { listLatestJobs: () => [{ source: "paris-cl", status: "completed" }] });
  stubModule("src/services/scraperScheduler", { getSchedulerStatus: () => ({ enabled: true, nextRunAt: "2026-12-08T09:00:00.000Z" }) });
  mockFetch([
    [/\/projects\/p1$/, 200, { project: { data_transfer_bytes: 1e9, compute_time_seconds: 3600 } }],
    [/\/projects\/p1\/branches$/, 200, { branches: [] }],
    [/\/projects\/p1\/endpoints$/, 200, { endpoints: [{ type: "read_write", current_state: "active" }] }],
  ]);
  const { getHealth } = require("../src/services/healthService");

  requests.length = 0;
  const first = await getHealth();
  assert.equal(first.backend.status, "ok");
  assert.equal(first.database.status, "ok");
  assert.equal(first.database.computeState, "active");
  assert.equal(first.catalog.products, 10);
  assert.equal(first.syncJobs[0].source, "paris-cl");
  assert.equal(first.providers.neon.transfer.usedBytes, 1e9);
  assert.deepEqual(first.providers.render, { configured: false, checkedAt: first.providers.render.checkedAt });
  assert.ok(!JSON.stringify(first).includes("neon-secret"), "tokens never appear in the report");
  assert.deepEqual(queries, ["SELECT 1"]);

  const firstCalls = requests.length;
  const second = await getHealth({ force: true });
  // Usage is cached (a forced refresh within a minute is ignored); only the
  // compute state is asked again.
  assert.equal(requests.length - firstCalls, 1);
  assert.equal(second.providers.neon.checkedAt, first.providers.neon.checkedAt);
});
