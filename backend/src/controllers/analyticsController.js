const analyticsRepository = require("../models/analyticsRepository");
const { CATALOG_SOURCES } = require("../models/catalogRepository");
const stores = new Map(CATALOG_SOURCES.flatMap(source => [
  [source, source], [source.replace(/-cl$/, "-online"), source],
]));
stores.set("mercadolibre", "mercadolibre");
const pages = new Set(["detail", "comparison", "listing", "card", "favorites", "home", "recommendations"]);

async function trackOutboundClick(req, res, next) {
  const { store, productId, page } = req.body || {};
  if (typeof store !== "string" || !stores.has(store) ||
      typeof productId !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,254}$/.test(productId) ||
      typeof page !== "string" || !pages.has(page)) {
    return res.status(400).json({ error: "Evento de clic inválido." });
  }
  try {
    await analyticsRepository.recordOutboundClick({ store: stores.get(store), productId, page });
    res.status(204).send();
  } catch (err) { next(err); }
}

function safePage(value) {
  const page = String(value || "/").trim();
  return page.startsWith("/") && page.length <= 160 ? page : "/";
}

async function trackPageView(req, res, next) {
  try {
    await analyticsRepository.recordPageView(safePage(req.body?.page));
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

async function getMetrics(_req, res, next) {
  try {
    res.json({ metrics: await analyticsRepository.getDashboardMetrics() });
  } catch (err) {
    next(err);
  }
}

async function setAdRevenue(req, res, next) {
  try {
    const revenue = Number(req.body?.revenue);
    if (!Number.isFinite(revenue) || revenue < 0 || revenue > 999999999) {
      return res.status(400).json({ error: "Ingresa un monto válido de ingresos publicitarios." });
    }
    await analyticsRepository.setReportedAdRevenue(revenue);
    res.json({ metrics: await analyticsRepository.getDashboardMetrics() });
  } catch (err) {
    next(err);
  }
}

module.exports = { trackPageView, trackOutboundClick, getMetrics, setAdRevenue };
