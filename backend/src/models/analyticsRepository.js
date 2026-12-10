const { query } = require("../data/pgDatabase");
const env = require("../config/env");

function dateKey(value) {
  return new Date(value).toISOString().slice(0, 10);
}

function monthKey(value = new Date()) {
  return dateKey(value).slice(0, 7);
}

async function recordPageView(page) {
  await query("INSERT INTO analytics_events (event_type, page) VALUES ($1, $2)", ["page_view", page]);
}

async function recordOutboundClick({ store, productId, page }) {
  await query("INSERT INTO analytics_outbound_clicks (store_id, product_id, page) VALUES ($1, $2, $3)", [store, productId, page]);
  clearMetricsCache();
}

async function getOutboundMetrics(now) {
  const until = now.toISOString();
  const since = days => new Date(now.getTime() - days * 86400000).toISOString();
  const { rows } = await query(`SELECT store_id, product_id,
    COUNT(*) FILTER (WHERE occurred_at >= $2)::int AS clicks_7,
    COUNT(*)::int AS clicks_30,
    COUNT(*) FILTER (WHERE store_id = 'mercadolibre' AND occurred_at >= $2)::int AS affiliate_7,
    COUNT(*) FILTER (WHERE store_id = 'mercadolibre')::int AS affiliate_30
    FROM analytics_outbound_clicks WHERE occurred_at >= $1 AND occurred_at <= $3
    GROUP BY GROUPING SETS ((store_id), (product_id))`, [since(30), since(7), until]);
  const period = days => {
    const byStore = [], byProduct = [];
    for (const row of rows || []) {
      const clicks = Number(row[`clicks_${days}`]) || 0;
      if (!clicks) continue;
      if (row.store_id != null) byStore.push({ store: row.store_id, clicks });
      else byProduct.push({ productId: row.product_id, clicks, mercadolibre: Number(row[`affiliate_${days}`]) || 0 });
    }
    byStore.sort((a, b) => b.clicks - a.clicks || a.store.localeCompare(b.store));
    byProduct.sort((a, b) => b.clicks - a.clicks || a.productId.localeCompare(b.productId));
    return { total: byStore.reduce((sum, row) => sum + row.clicks, 0), mercadolibre: byStore.find(row => row.store === "mercadolibre")?.clicks || 0, byStore, byProduct };
  };
  return { last7Days: period(7), last30Days: period(30) };
}

// El panel se recarga a mano y con cada cambio de ingresos: dentro del TTL
// se reutiliza el mismo resultado (o la consulta en curso) en vez de volver a
// consultar la base.
let metricsCache = null;

function clearMetricsCache() {
  metricsCache = null;
}

async function getDashboardMetrics() {
  const now = Date.now();
  if (metricsCache && now - metricsCache.at < env.analyticsMetricsTtlMs) return metricsCache.promise;
  const promise = computeDashboardMetrics(new Date(now));
  const entry = { at: now, promise };
  metricsCache = entry;
  promise.catch(() => {
    if (metricsCache === entry) metricsCache = null;
  });
  return promise;
}

// Todas las agregaciones corren en Postgres: antes se descargaban todas las
// filas de analytics_events de las últimas dos semanas (y todos los usuarios)
// para contarlas en JavaScript. Las claves de día siguen siendo fechas UTC,
// igual que dateKey().
async function computeDashboardMetrics(now) {
  const today = dateKey(now);
  const weekAgo = new Date(now);
  weekAgo.setUTCDate(weekAgo.getUTCDate() - 6);
  weekAgo.setUTCHours(0, 0, 0, 0);
  const previousWeekStart = new Date(weekAgo);
  previousWeekStart.setUTCDate(previousWeekStart.getUTCDate() - 7);
  const todayStart = new Date(`${today}T00:00:00.000Z`);
  const tomorrowStart = new Date(weekAgo);
  tomorrowStart.setUTCDate(tomorrowStart.getUTCDate() + 7);

  const [userResult, dailyResult, pagesResult, revenueResult, monthlyResult, outboundClicks] = await Promise.all([
    query(
      `SELECT COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE created_at >= $1 AND created_at < $2)::int AS new_today,
        COUNT(*) FILTER (WHERE created_at >= $3)::int AS new_last_7_days
       FROM users`,
      [todayStart.toISOString(), tomorrowStart.toISOString(), weekAgo.toISOString()]
    ),
    // Como mucho ~15 filas: una por día UTC con eventos desde hace dos semanas.
    query(
      `SELECT to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, COUNT(*)::int AS views
       FROM analytics_events
       WHERE occurred_at >= $1
       GROUP BY day`,
      [previousWeekStart.toISOString()]
    ),
    // Mismo desempate que el orden estable anterior: a igual cantidad gana la
    // página vista primero en el período.
    query(
      `SELECT page, COUNT(*)::int AS views, COUNT(*) OVER ()::int AS unique_pages
       FROM analytics_events
       WHERE occurred_at >= $1 AND occurred_at < $2
       GROUP BY page
       ORDER BY views DESC, MIN(occurred_at) ASC, page ASC
       LIMIT 5`,
      [weekAgo.toISOString(), tomorrowStart.toISOString()]
    ),
    query("SELECT value FROM app_metadata WHERE key = $1", [`ad_revenue:${monthKey(now)}`]),
    query(
      `SELECT to_char(occurred_at, 'YYYY-MM') AS month, COUNT(*)::int AS views
       FROM analytics_events
       WHERE event_type = 'page_view'
       GROUP BY month
       ORDER BY month ASC`
    ),
    getOutboundMetrics(now),
  ]);

  const userCounts = userResult.rows?.[0] || {};
  const dayKeys = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(weekAgo);
    date.setUTCDate(weekAgo.getUTCDate() + index);
    return dateKey(date);
  });
  const viewsByDay = new Map(dayKeys.map(day => [day, 0]));
  let previous7Days = 0;

  for (const row of dailyResult.rows || []) {
    const views = Number(row.views) || 0;
    if (viewsByDay.has(row.day)) viewsByDay.set(row.day, viewsByDay.get(row.day) + views);
    else previous7Days += views;
  }

  const topPages = (pagesResult.rows || []).map(row => ({ page: row.page, views: Number(row.views) || 0 }));
  const revenue = Math.max(0, Number(revenueResult.rows?.[0]?.value || 0));
  const monthly = (monthlyResult.rows || []).map(row => ({ month: row.month, views: Number(row.views) || 0 }));
  const allTime = monthly.reduce((sum, row) => sum + row.views, 0);
  return {
    outboundClicks,
    users: {
      total: Number(userCounts.total) || 0,
      newToday: Number(userCounts.new_today) || 0,
      newLast7Days: Number(userCounts.new_last_7_days) || 0,
    },
    views: {
      today: viewsByDay.get(today) || 0,
      last7Days: [...viewsByDay.values()].reduce((sum, value) => sum + value, 0),
      previous7Days,
      uniquePages: Number(pagesResult.rows?.[0]?.unique_pages) || 0,
      allTime,
      series: dayKeys.map(day => ({ date: day, views: viewsByDay.get(day) || 0 })),
      monthly,
      topPages,
    },
    ads: {
      currentMonth: monthKey(now),
      revenueCLP: Number.isFinite(revenue) ? Math.round(revenue) : 0,
      source: "manual",
      connected: false,
    },
  };
}

async function setReportedAdRevenue(revenue) {
  const key = `ad_revenue:${monthKey()}`;
  await query(
    "INSERT INTO app_metadata (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
    [key, String(Math.round(revenue))]
  );
  // El admin ve el monto recién guardado, no el del caché.
  clearMetricsCache();
}

module.exports = { recordPageView, recordOutboundClick, getDashboardMetrics, setReportedAdRevenue, clearMetricsCache };
