const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

function stubModule(relativePath, exports) {
  const file = require.resolve(path.join(__dirname, "..", relativePath));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
}

const calls = [];
let revenue = "1500";
const now = new Date();
const dayKey = (offset) => {
  const date = new Date(now);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};

stubModule("src/data/pgDatabase", {
  query: async (sql, params) => {
    calls.push(sql);
    if (sql.includes("FROM users")) return { rows: [{ total: 7, new_today: 1, new_last_7_days: 3 }] };
    if (sql.includes("AS day")) {
      return { rows: [
        { day: dayKey(0), views: 5 },
        { day: dayKey(-6), views: 2 },
        { day: dayKey(-7), views: 4 }, // previous week
        { day: dayKey(-13), views: 1 },
      ] };
    }
    if (sql.includes("unique_pages")) {
      return { rows: [
        { page: "/", views: 4, unique_pages: 3 },
        { page: "/ofertas", views: 2, unique_pages: 3 },
        { page: "/perfumes/x", views: 1, unique_pages: 3 },
      ] };
    }
    if (sql.includes("FROM app_metadata")) return { rows: [{ value: revenue }] };
    if (sql.includes("INSERT INTO app_metadata")) { revenue = params[1]; return { rows: [] }; }
    if (sql.includes("to_char(occurred_at, 'YYYY-MM')")) return { rows: [{ month: "2026-11", views: 10 }, { month: "2026-12", views: 12 }] };
    return { rows: [] };
  },
});

const analytics = require("../src/models/analyticsRepository");

test("builds the same dashboard shape from aggregated rows", async () => {
  analytics.clearMetricsCache();
  const metrics = await analytics.getDashboardMetrics();
  assert.deepEqual(metrics.users, { total: 7, newToday: 1, newLast7Days: 3 });
  assert.equal(metrics.views.today, 5);
  assert.equal(metrics.views.last7Days, 7);
  assert.equal(metrics.views.previous7Days, 5);
  assert.equal(metrics.views.uniquePages, 3);
  assert.equal(metrics.views.allTime, 22);
  assert.equal(metrics.views.series.length, 7);
  assert.equal(metrics.views.series[0].date, dayKey(-6));
  assert.equal(metrics.views.series[0].views, 2);
  assert.equal(metrics.views.series[6].date, dayKey(0));
  assert.deepEqual(metrics.views.topPages, [
    { page: "/", views: 4 },
    { page: "/ofertas", views: 2 },
    { page: "/perfumes/x", views: 1 },
  ]);
  assert.equal(metrics.ads.revenueCLP, 1500);
  // No query downloads raw events or user rows any more.
  assert.ok(calls.every((sql) => !/SELECT\s+(page,\s*occurred_at|created_at)\s+FROM/.test(sql)));
});

test("reuses cached metrics within the TTL", async () => {
  analytics.clearMetricsCache();
  calls.length = 0;
  const [first, second] = await Promise.all([analytics.getDashboardMetrics(), analytics.getDashboardMetrics()]);
  const third = await analytics.getDashboardMetrics();
  assert.equal(calls.length, 5, "one round of queries for three reads");
  assert.equal(first, second);
  assert.equal(first, third);
});

test("saving ad revenue refreshes the cached metrics", async () => {
  analytics.clearMetricsCache();
  await analytics.getDashboardMetrics();
  await analytics.setReportedAdRevenue(2500);
  const metrics = await analytics.getDashboardMetrics();
  assert.equal(metrics.ads.revenueCLP, 2500);
});
