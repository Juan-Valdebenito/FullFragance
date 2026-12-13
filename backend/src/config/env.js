try {
  require("dotenv").config();
} catch (error) {
  if (error.code !== "MODULE_NOT_FOUND") throw error;
}

const isProduction = process.env.NODE_ENV === "production";
const configuredJwtSecret = process.env.JWT_SECRET || "";
const totpEncryptionKey = process.env.TOTP_ENCRYPTION_KEY || "";
if (isProduction && configuredJwtSecret.length < 32) {
  throw new Error("JWT_SECRET debe estar configurado y tener al menos 32 caracteres en producción.");
}
if ((isProduction || totpEncryptionKey) && !/^[a-fA-F0-9]{64}$/.test(totpEncryptionKey)) {
  throw new Error("TOTP_ENCRYPTION_KEY debe contener 64 caracteres hexadecimales (32 bytes). Es obligatoria en producción.");
}

function parseOrigins(value) {
  const defaults = ["http://localhost:3001", "http://127.0.0.1:3001"];
  const origins = (value || "")
    .split(",")
    .map((origin) => origin.trim().replace(/\/$/, ""))
    .filter(Boolean);
  return origins.length ? origins : defaults;
}

module.exports = {
  port: process.env.PORT || 3000,
  isProduction,
  totpEncryptionKey,
  turnstileSecretKey: process.env.TURNSTILE_SECRET_KEY || "",
  jwtSecret: configuredJwtSecret || "dev-secret-no-usar-en-produccion",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "1d",
  googleClientId: process.env.GOOGLE_CLIENT_ID || "",
  adminEmails: (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean),
  frontendOrigins: parseOrigins(process.env.FRONTEND_ORIGINS),
  // Render terminates the public connection at its reverse proxy. Explicit
  // TRUST_PROXY=false still supports deployments directly exposed to clients.
  trustProxy: (process.env.TRUST_PROXY ?? process.env.RENDER) === "true" ? 1 : false,
  databaseUrl: process.env.DATABASE_URL || "",
  pgHost: process.env.PGHOST || "localhost",
  pgPort: Number(process.env.PGPORT || 5432),
  pgDatabase: process.env.PGDATABASE || "fullfragance",
  pgUser: process.env.PGUSER || "postgres",
  pgPassword: process.env.PGPASSWORD || "postgres",
  sqlitePath: process.env.SQLITE_PATH || "./data/catalog.sqlite",
  scraperApiKey: process.env.SCRAPER_API_KEY || "",
  falabellaUserAgent:
    process.env.FALABELLA_USER_AGENT ||
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
  falabellaMinDelayMs: Number(process.env.FALABELLA_MIN_DELAY_MS || 1500),
  falabellaMaxDelayMs: Number(process.env.FALABELLA_MAX_DELAY_MS || 3000),
  falabellaRequestTimeoutMs: Number(process.env.FALABELLA_REQUEST_TIMEOUT_MS || 20000),
  falabellaFixtureDir: process.env.FALABELLA_FIXTURE_DIR || "",
  falabellaPerfumesUrl:
    process.env.FALABELLA_PERFUMES_URL ||
    "https://www.falabella.com/falabella-cl/search?Ntt=perfume",
  falabellaPdpSitemapIndexUrl:
    process.env.FALABELLA_PDP_SITEMAP_INDEX_URL ||
    "https://www.falabella.com/static/site/sitemaps/pdp/pdp_cl_FA_COM-index.xml",
  // Tiendas oficiales de marca dentro de Falabella que se suman al catálogo.
  falabellaOfficialStoreUrls: (
    process.env.FALABELLA_OFFICIAL_STORE_URLS ||
    "https://www.falabella.com/falabella-cl/seller/Natura"
  ).split(",").map((value) => value.trim()).filter(Boolean),
  falabellaSitemapFilesToScan: Number(process.env.FALABELLA_SITEMAP_FILES_TO_SCAN || 8),
  ripleyUserAgent:
    process.env.RIPLEY_USER_AGENT ||
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
  ripleyMinDelayMs: Number(process.env.RIPLEY_MIN_DELAY_MS || 1200),
  ripleyMaxDelayMs: Number(process.env.RIPLEY_MAX_DELAY_MS || 2500),
  ripleyRequestTimeoutMs: Number(process.env.RIPLEY_REQUEST_TIMEOUT_MS || 20000),
  ripleyCurlFallback: process.env.RIPLEY_CURL_FALLBACK !== "false",
  // Scrapling (Python, TLS de Chrome via curl_cffi) para saltar el bloqueo de
  // Cloudflare. "fallback": solo tras un 403; "first": no intenta fetch de
  // Node (útil en Render, donde siempre da 403); "off": desactivado.
  ripleyScrapling: (process.env.RIPLEY_SCRAPLING || "fallback").toLowerCase(),
  ripleyScraplingMode: process.env.RIPLEY_SCRAPLING_MODE || "fetcher",
  ripleyScraplingPython: process.env.RIPLEY_SCRAPLING_PYTHON || "",
  // Proxy (idealmente residencial) para Scrapling: http://user:pass@host:port
  ripleyProxy: process.env.RIPLEY_PROXY || "",
  ripleyFixtureDir: process.env.RIPLEY_FIXTURE_DIR || "",
  ripleyPerfumesUrl:
    process.env.RIPLEY_PERFUMES_URL ||
    "https://simple.ripley.cl/belleza/perfumeria?source=menu&s=mdco",
  alishaUserAgent:
    process.env.ALISHA_USER_AGENT ||
    "FullFragranceCatalogBot/1.0 (+catalog comparison; contact: admin@fullfragrance.local)",
  alishaMinDelayMs: Number(process.env.ALISHA_MIN_DELAY_MS || 500),
  alishaMaxDelayMs: Number(process.env.ALISHA_MAX_DELAY_MS || 1000),
  alishaRequestTimeoutMs: Number(process.env.ALISHA_REQUEST_TIMEOUT_MS || 20000),
  alishaFixtureDir: process.env.ALISHA_FIXTURE_DIR || "",
  alishaCollectionUrl:
    process.env.ALISHA_COLLECTION_URL ||
    "https://alishaperfumes.cl/collections/perfumes/products.json",
  silkUserAgent:
    process.env.SILK_USER_AGENT ||
    "FullFragranceCatalogBot/1.0 (+catalog comparison; contact: admin@fullfragrance.local)",
  silkMinDelayMs: Number(process.env.SILK_MIN_DELAY_MS || 500),
  silkMaxDelayMs: Number(process.env.SILK_MAX_DELAY_MS || 1000),
  silkRequestTimeoutMs: Number(process.env.SILK_REQUEST_TIMEOUT_MS || 20000),
  silkCollectionUrl:
    process.env.SILK_COLLECTION_URL ||
    "https://silkperfumes.cl/collections/perfumes/products.json",
  eliteUserAgent:
    process.env.ELITE_USER_AGENT ||
    "FullFragranceCatalogBot/1.0 (+catalog comparison; contact: admin@fullfragrance.local)",
  eliteMinDelayMs: Number(process.env.ELITE_MIN_DELAY_MS || 500),
  eliteMaxDelayMs: Number(process.env.ELITE_MAX_DELAY_MS || 1000),
  eliteRequestTimeoutMs: Number(process.env.ELITE_REQUEST_TIMEOUT_MS || 20000),
  eliteCollectionUrl:
    process.env.ELITE_COLLECTION_URL ||
    "https://www.eliteperfumes.cl/collections/perfumes/products.json",
  leparisUserAgent:
    process.env.LEPARIS_USER_AGENT ||
    "FullFragranceCatalogBot/1.0 (+catalog comparison; contact: admin@fullfragrance.local)",
  leparisMinDelayMs: Number(process.env.LEPARIS_MIN_DELAY_MS || 500),
  leparisMaxDelayMs: Number(process.env.LEPARIS_MAX_DELAY_MS || 1000),
  leparisRequestTimeoutMs: Number(process.env.LEPARIS_REQUEST_TIMEOUT_MS || 20000),
  leparisCollectionUrl:
    process.env.LEPARIS_COLLECTION_URL ||
    "https://leparisparfums.com/collections/all/products.json",
  dreamsUserAgent:
    process.env.DREAMS_USER_AGENT ||
    "FullFragranceCatalogBot/1.0 (+catalog comparison; contact: admin@fullfragrance.local)",
  dreamsMinDelayMs: Number(process.env.DREAMS_MIN_DELAY_MS || 500),
  dreamsMaxDelayMs: Number(process.env.DREAMS_MAX_DELAY_MS || 1000),
  dreamsRequestTimeoutMs: Number(process.env.DREAMS_REQUEST_TIMEOUT_MS || 30000),
  dreamsMcpEndpoint:
    process.env.DREAMS_MCP_ENDPOINT ||
    "https://dreamsparfums.cl/api/mcp",
  cosmeticUserAgent:
    process.env.COSMETIC_USER_AGENT ||
    "FullFragranceCatalogBot/1.0 (+catalog comparison; contact: admin@fullfragrance.local)",
  cosmeticMinDelayMs: Number(process.env.COSMETIC_MIN_DELAY_MS || 500),
  cosmeticMaxDelayMs: Number(process.env.COSMETIC_MAX_DELAY_MS || 1000),
  cosmeticRequestTimeoutMs: Number(process.env.COSMETIC_REQUEST_TIMEOUT_MS || 20000),
  cosmeticUcpEndpoint:
    process.env.COSMETIC_UCP_ENDPOINT ||
    "https://cosmetic-chile.myshopify.com/api/ucp/mcp",
  cosmeticUcpAgentProfile:
    process.env.COSMETIC_UCP_AGENT_PROFILE ||
    "https://shopify.dev/ucp/agent-profiles/2026-04-08/valid-with-capabilities.json",
  avinariUserAgent:
    process.env.AVINARI_USER_AGENT ||
    "FullFragranceCatalogBot/1.0 (+catalog comparison; contact: admin@fullfragrance.local)",
  avinariMinDelayMs: Number(process.env.AVINARI_MIN_DELAY_MS || 60000),
  avinariMaxDelayMs: Number(process.env.AVINARI_MAX_DELAY_MS || 65000),
  avinariRequestTimeoutMs: Number(process.env.AVINARI_REQUEST_TIMEOUT_MS || 20000),
  avinariUcpEndpoint:
    process.env.AVINARI_UCP_ENDPOINT ||
    "https://avinari.myshopify.com/api/ucp/mcp",
  avinariUcpAgentProfile:
    process.env.AVINARI_UCP_AGENT_PROFILE ||
    "https://shopify.dev/ucp/agent-profiles/2026-04-08/valid-with-capabilities.json",
  parisUserAgent:
    process.env.PARIS_USER_AGENT ||
    "FullFragranceCatalogBot/1.0 (+catalog comparison; contact: admin@fullfragrance.local)",
  parisMinDelayMs: Number(process.env.PARIS_MIN_DELAY_MS || 150),
  parisMaxDelayMs: Number(process.env.PARIS_MAX_DELAY_MS || 300),
  parisRequestTimeoutMs: Number(process.env.PARIS_REQUEST_TIMEOUT_MS || 20000),
  parisFixtureDir: process.env.PARIS_FIXTURE_DIR || "",
  parisPerfumesUrl:
    process.env.PARIS_PERFUMES_URL ||
    "https://www.paris.cl/belleza/perfumes/",
  parisSearchApiUrl:
    process.env.PARIS_SEARCH_API_URL ||
    "https://be-paris-backend-cl-ms-search.ccom.paris.cl/products/",
  parisApplicationId:
    process.env.PARIS_APPLICATION_ID ||
    "34bb8686968a85a272a6c546ddcb9860db1ea14ee72f5207ef0c028280a6e7bc",
  abcUserAgent:
    process.env.ABC_USER_AGENT ||
    "FullFragranceCatalogBot/1.0 (+catalog comparison; contact: admin@fullfragrance.local)",
  abcMinDelayMs: Number(process.env.ABC_MIN_DELAY_MS || 1500),
  abcMaxDelayMs: Number(process.env.ABC_MAX_DELAY_MS || 3000),
  abcRequestTimeoutMs: Number(process.env.ABC_REQUEST_TIMEOUT_MS || 20000),
  abcFixtureDir: process.env.ABC_FIXTURE_DIR || "",
  abcPerfumesUrl:
    process.env.ABC_PERFUMES_URL ||
    "https://www.abc.cl/belleza/perfumes/",
  abcSitemapIndexUrl:
    process.env.ABC_SITEMAP_INDEX_URL ||
    "https://www.abc.cl/sitemap_index.xml",
  abcSitemapCacheTtlMs: Number(process.env.ABC_SITEMAP_CACHE_TTL_MS || 900000),
  // Días de historial de precios que se guardan y se muestran. Lo más antiguo
  // se borra en cada sincronización para no saturar la base.
  priceHistoryRetentionDays: Math.max(7, Number(process.env.PRICE_HISTORY_RETENTION_DAYS || 30)),
  // How often (at most) the in-memory catalog checks a ~1 KB per-store
  // fingerprint to notice writes made by another process (scripts/sync-store.js).
  // Syncs run by this backend invalidate the cache directly. 0 disables it.
  // A scraped perfume is stored only when it is sold by at least this many
  // stores, so the database keeps just what the site can compare. Perfumes
  // below it are kept as a compact name list (catalog_singles) so a later
  // sync of another store can still match them. 1 stores everything.
  catalogMinStores: Math.max(1, Number(process.env.CATALOG_MIN_STORES || 2)),
  catalogRevalidateMs: Math.max(0, Number(process.env.CATALOG_REVALIDATE_MS ?? 15 * 60 * 1000)),
  // Admin "Salud" panel. Every provider is optional: without its token the
  // card says "no configurado". Tokens never leave the backend.
  health: {
    cacheTtlMs: Math.max(60000, Number(process.env.HEALTH_CACHE_TTL_MS || 10 * 60 * 1000)),
    requestTimeoutMs: Number(process.env.HEALTH_REQUEST_TIMEOUT_MS || 8000),
    neon: {
      apiKey: process.env.NEON_API_KEY || "",
      projectId: process.env.NEON_PROJECT_ID || "",
      // Neon Free plan (per project, per month).
      transferLimitBytes: Number(process.env.NEON_TRANSFER_LIMIT_GB || 5) * 1e9,
      computeLimitHours: Number(process.env.NEON_COMPUTE_LIMIT_CU_HOURS || 100),
    },
    render: {
      apiKey: process.env.RENDER_API_KEY || "",
      // Render sets RENDER_SERVICE_ID, RENDER_GIT_COMMIT and RENDER_GIT_BRANCH itself.
      serviceId: process.env.RENDER_SERVICE_ID || "",
      commit: process.env.RENDER_GIT_COMMIT || "",
      branch: process.env.RENDER_GIT_BRANCH || "",
      // Not published by Render: copy it from your Billing page if you want a bar.
      bandwidthLimitGb: Number(process.env.RENDER_BANDWIDTH_LIMIT_GB || 0),
      instanceHoursLimit: Number(process.env.RENDER_INSTANCE_HOURS_LIMIT || 750),
    },
    vercel: {
      token: process.env.VERCEL_TOKEN || "",
      projectId: process.env.VERCEL_PROJECT_ID || "",
      teamId: process.env.VERCEL_TEAM_ID || "",
    },
  },
  // Admin dashboard metrics cache, clamped to 1-5 minutes.
  analyticsMetricsTtlMs: Math.min(300000, Math.max(60000, Number(process.env.ANALYTICS_METRICS_TTL_MS || 120000))),
  preunicUserAgent:
    process.env.PREUNIC_USER_AGENT ||
    "FullFragranceCatalogBot/1.0 (+catalog comparison; contact: admin@fullfragrance.local)",
  preunicMinDelayMs: Number(process.env.PREUNIC_MIN_DELAY_MS || 350),
  preunicMaxDelayMs: Number(process.env.PREUNIC_MAX_DELAY_MS || 750),
  preunicRequestTimeoutMs: Number(process.env.PREUNIC_REQUEST_TIMEOUT_MS || 20000),
  preunicFixtureDir: process.env.PREUNIC_FIXTURE_DIR || "",
  preunicPerfumesUrl:
    process.env.PREUNIC_PERFUMES_URL ||
    "https://preunic.cl/t/perfume",
  preunicCatalogApiUrl:
    process.env.PREUNIC_CATALOG_API_URL ||
    "https://api.empathy.co/search/v1/query/preunic/browse",
  lodoroUserAgent:
    process.env.LODORO_USER_AGENT ||
    "FullFragranceCatalogBot/1.0 (+catalog comparison; contact: admin@fullfragrance.local)",
  lodoroMinDelayMs: Number(process.env.LODORO_MIN_DELAY_MS || 500),
  lodoroMaxDelayMs: Number(process.env.LODORO_MAX_DELAY_MS || 1000),
  lodoroRequestTimeoutMs: Number(process.env.LODORO_REQUEST_TIMEOUT_MS || 20000),
  // The public products.json listing is rate limited much harder than UCP,
  // so full catalog pages are spaced out on their own delay.
  lodoroCollectionUrl:
    process.env.LODORO_COLLECTION_URL ||
    "https://www.lodoro.cl/collections/perfumes/products.json",
  lodoroCatalogMinDelayMs: Number(process.env.LODORO_CATALOG_MIN_DELAY_MS || 12000),
  lodoroCatalogMaxDelayMs: Number(process.env.LODORO_CATALOG_MAX_DELAY_MS || 15000),
  lodoroCatalogMaxRetries: Number(process.env.LODORO_CATALOG_MAX_RETRIES || 5),
  lodoroUcpEndpoint:
    process.env.LODORO_UCP_ENDPOINT ||
    "https://lodoro.myshopify.com/api/ucp/mcp",
  lodoroUcpAgentProfile:
    process.env.LODORO_UCP_AGENT_PROFILE ||
    "https://shopify.dev/ucp/agent-profiles/2026-04-08/valid-with-capabilities.json",
  hitesUserAgent:
    process.env.HITES_USER_AGENT ||
    "FullFragranceCatalogBot/1.0 (+catalog comparison; contact: admin@fullfragrance.local)",
  hitesMinDelayMs: Number(process.env.HITES_MIN_DELAY_MS || 1000),
  hitesMaxDelayMs: Number(process.env.HITES_MAX_DELAY_MS || 2000),
  hitesRequestTimeoutMs: Number(process.env.HITES_REQUEST_TIMEOUT_MS || 30000),
  hitesFixtureDir: process.env.HITES_FIXTURE_DIR || "",
  hitesPerfumesUrl:
    process.env.HITES_PERFUMES_URL ||
    "https://www.hites.com/belleza/perfumes/",
  scraperMockPrices: process.env.SCRAPER_MOCK_PRICES !== "false" && process.env.NODE_ENV !== "production",

  // ── Scheduler de scraping (cron) ─────────────────────────────────
  scraperCronEnabled: process.env.SCRAPER_CRON_ENABLED === "true",
  // Una vez al día (4:00, hora de Santiago): cada pasada completa lee y escribe
  // todas las tiendas, y más seguido gasta el plan gratis de Neon sin necesidad.
  scraperCronSchedule: process.env.SCRAPER_CRON_SCHEDULE || "0 4 * * *",
  scraperCronStaggerMs: Number(process.env.SCRAPER_CRON_STAGGER_MS || 60000),
  scraperCronTimezone: process.env.SCRAPER_CRON_TIMEZONE || "America/Santiago",
};
