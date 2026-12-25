const { Pool } = require("pg");
const fs = require("fs");
const path = require("path");
const env = require("../config/env");

let pool = null;
let isInitialized = false;
let initPromise = null;
let useMemoryFallback = false;

// Fallback en memoria si PG no está disponible (ej. durante npm test sin servicio pg activo)
const memoryStore = {
  users: [],
  olfactoryNotes: [],
  baseProducts: [],
  chains: [],
  scrapedProducts: new Map(), // key: `${source}:${sku}`
  priceHistory: new Map(), // key: `${source}:${sku}:${observed_on}`
  appMetadata: new Map(),
  analyticsEvents: [],
  outboundClicks: [],
  reviews: [],
};
const FALLBACK_DATA_PATH = path.join(__dirname, "local-data.json");

function loadPersistentFallback() {
  if (!fs.existsSync(FALLBACK_DATA_PATH)) return false;
  try {
    const saved = JSON.parse(fs.readFileSync(FALLBACK_DATA_PATH, "utf-8"));
    memoryStore.users = saved.users || [];
    memoryStore.olfactoryNotes = saved.olfactoryNotes || [];
    memoryStore.baseProducts = saved.baseProducts || [];
    memoryStore.chains = saved.chains || [];
    memoryStore.scrapedProducts = new Map(saved.scrapedProducts || []);
    memoryStore.priceHistory = new Map(saved.priceHistory || []);
    memoryStore.appMetadata = new Map(saved.appMetadata || []);
    memoryStore.analyticsEvents = saved.analyticsEvents || [];
    memoryStore.outboundClicks = saved.outboundClicks || [];
    memoryStore.reviews = saved.reviews || [];
    return true;
  } catch (error) {
    console.warn("No se pudo leer el respaldo local; se reconstruirá:", error.message);
    return false;
  }
}

function savePersistentFallback() {
  const data = {
    users: memoryStore.users,
    olfactoryNotes: memoryStore.olfactoryNotes,
    baseProducts: memoryStore.baseProducts,
    chains: memoryStore.chains,
    scrapedProducts: [...memoryStore.scrapedProducts.entries()],
    priceHistory: [...memoryStore.priceHistory.entries()],
    appMetadata: [...memoryStore.appMetadata.entries()],
    analyticsEvents: memoryStore.analyticsEvents,
    outboundClicks: memoryStore.outboundClicks,
    reviews: memoryStore.reviews,
  };
  fs.writeFileSync(FALLBACK_DATA_PATH, JSON.stringify(data, null, 2));
}

function getPool() {
  if (!pool) {
    const config = env.databaseUrl
      ? { connectionString: env.databaseUrl }
      : {
        host: env.pgHost,
        port: env.pgPort,
        database: env.pgDatabase,
        user: env.pgUser,
        password: env.pgPassword,
      };

    // En desarrollo, timeout corto para detectar rápido si no hay Postgres local (fallback a memoria).
    // En producción, Supabase está a varios saltos de red (Render Oregon -> Supabase São Paulo) y
    // un timeout de 2s corta conexiones válidas, sobre todo al despertar de estar dormido (free tier).
    pool = new Pool({
      ...config,
      connectionTimeoutMillis: env.isProduction ? 15000 : 2000,
      max: 10,
    });

    pool.on("error", (err) => {
      console.error("Error inesperado en cliente de PostgreSQL pool:", err.message);
    });
  }
  return pool;
}

async function query(text, params) {
  await ensureInitialized();
  if (useMemoryFallback) {
    // Acepta también la forma { text, values, binary } de pg.
    return typeof text === "object" ? memoryQuery(text.text, text.values) : memoryQuery(text, params);
  }
  const p = getPool();
  return p.query(text, params);
}

// Ejecuta fn con una función de consulta ligada a una transacción: o se
// aplican todas las consultas o ninguna, y los lectores no ven estados a
// medias. El respaldo en memoria no tiene transacciones; ahí corre directo.
async function transaction(fn) {
  await ensureInitialized();
  if (useMemoryFallback) return fn(memoryQuery);
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn((text, params) => client.query(text, params));
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

async function initDatabase() {
  if (isInitialized) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const p = getPool();
      // Test de conexión
      const client = await p.connect();
      client.release();

      // Crear esquemas en PostgreSQL. Todas las tablas usan IF NOT EXISTS para
      // que ejecutar la migración más de una vez no borre ni duplique datos.
      await p.query(`
        CREATE TABLE IF NOT EXISTS olfactory_notes (
          id VARCHAR(50) PRIMARY KEY,
          name VARCHAR(255) NOT NULL,
          family VARCHAR(255) NOT NULL,
          description TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS base_products (
          id VARCHAR(50) PRIMARY KEY,
          name VARCHAR(255) NOT NULL,
          brand VARCHAR(255) NOT NULL,
          unit VARCHAR(100) NOT NULL,
          base_price INTEGER NOT NULL,
          category VARCHAR(100) NOT NULL,
          gender VARCHAR(50) NOT NULL,
          description TEXT NOT NULL,
          notes JSONB NOT NULL DEFAULT '[]'::jsonb
        );

        CREATE TABLE IF NOT EXISTS chains (
          id VARCHAR(50) PRIMARY KEY,
          name VARCHAR(255) NOT NULL
        );

        CREATE TABLE IF NOT EXISTS users (
          id VARCHAR(255) PRIMARY KEY,
          name VARCHAR(255) NOT NULL,
          email VARCHAR(255) UNIQUE NOT NULL,
          password_hash TEXT,
          google_id VARCHAR(255),
          picture TEXT,
          role VARCHAR(50) NOT NULL DEFAULT 'customer',
          session_version INTEGER NOT NULL DEFAULT 0,
          favorites JSONB NOT NULL DEFAULT '[]'::jsonb,
          scent_preferences JSONB,
          created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        ALTER TABLE users DROP COLUMN IF EXISTS city;

        CREATE TABLE IF NOT EXISTS scraped_products (
          source VARCHAR(100) NOT NULL,
          sku VARCHAR(255) NOT NULL,
          brand VARCHAR(255),
          name VARCHAR(255) NOT NULL,
          price INTEGER,
          currency VARCHAR(10) NOT NULL DEFAULT 'CLP',
          presentation VARCHAR(255),
          image_url TEXT,
          available BOOLEAN NOT NULL DEFAULT FALSE,
          product_url TEXT NOT NULL,
          description TEXT,
          raw_json JSONB,
          first_seen_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
          last_seen_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (source, sku)
        );

        CREATE INDEX IF NOT EXISTS idx_scraped_products_source_seen
          ON scraped_products(source, last_seen_at DESC);

        -- Copia comprimida (gzip) de las filas que el catálogo lee de cada
        -- tienda, con la huella de scraped_products al momento de escribirla.
        -- Arrancar o recargar una tienda lee ~1/5 de los bytes en vez de las filas.
        CREATE TABLE IF NOT EXISTS catalog_snapshots (
          source TEXT PRIMARY KEY,
          fingerprint TEXT NOT NULL,
          rows_gz BYTEA NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
        );

        -- Perfumes de cada tienda que no se guardan en scraped_products por
        -- no estar en otra tienda: sólo sku, marca, nombre y presentación, en
        -- gzip. Sirven para que la próxima sincronización de otra tienda los
        -- pueda emparejar.
        CREATE TABLE IF NOT EXISTS catalog_singles (
          source TEXT PRIMARY KEY,
          item_count INTEGER NOT NULL,
          rows_gz BYTEA NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS price_history (
          source VARCHAR(100) NOT NULL,
          sku VARCHAR(255) NOT NULL,
          observed_on DATE NOT NULL,
          price INTEGER NOT NULL CHECK (price > 0),
          currency VARCHAR(10) NOT NULL DEFAULT 'CLP',
          available BOOLEAN NOT NULL DEFAULT FALSE,
          observed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (source, sku, observed_on)
        );

        -- La clave primaria (source, sku, observed_on) ya cubre estas consultas;
        -- el índice extra duplicaba espacio en disco.
        DROP INDEX IF EXISTS idx_price_history_product_date;


        CREATE TABLE IF NOT EXISTS app_metadata (
          key VARCHAR(100) PRIMARY KEY,
          value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS analytics_events (
          id BIGSERIAL PRIMARY KEY,
          event_type VARCHAR(30) NOT NULL,
          page VARCHAR(160) NOT NULL,
          occurred_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
        );

        CREATE INDEX IF NOT EXISTS idx_analytics_events_occurred_at
          ON analytics_events(occurred_at DESC);

        -- Reseñas públicas del sitio: nacen pendientes y sólo se muestran
        -- cuando un administrador las aprueba.
        CREATE TABLE IF NOT EXISTS reviews (
          id BIGSERIAL PRIMARY KEY,
          name VARCHAR(40) NOT NULL,
          body VARCHAR(600) NOT NULL,
          approved BOOLEAN NOT NULL DEFAULT false,
          created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
        );

        CREATE INDEX IF NOT EXISTS idx_reviews_approved_created
          ON reviews(approved, created_at DESC);

        CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_id
          ON users(google_id) WHERE google_id IS NOT NULL;

        CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
          ON users(LOWER(email));
      `);

      await p.query(fs.readFileSync(path.join(__dirname, "../../scripts/migrations/001-outbound-clicks.sql"), "utf8"));
      await p.query(fs.readFileSync(path.join(__dirname, "../../scripts/migrations/002-own-offers.sql"), "utf8"));
      await p.query(fs.readFileSync(path.join(__dirname, "../../scripts/migrations/003-own-history-search.sql"), "utf8"));

      // Compatible con instalaciones creadas antes de la revocación de sesiones.
      await p.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0");
      // Compatible con instalaciones creadas antes de guardar la descripción de la tienda.
      await p.query("ALTER TABLE scraped_products ADD COLUMN IF NOT EXISTS description TEXT");

      // Migrar datos legados desde db.json y catalog.sqlite si existen y la BD está limpia
      await seedAndMigrateFromLegacy(p);
      isInitialized = true;
    } catch (err) {
      const allowMemoryFallback = process.env.NODE_ENV === "test" || process.env.ALLOW_MEMORY_FALLBACK === "true";
      if (allowMemoryFallback) {
        console.warn("PostgreSQL no disponible, activando respaldo local persistente:", err.message);
        useMemoryFallback = true;
        seedMemoryFromLegacy();
        isInitialized = true;
      } else {
        console.error("Error inicializando base de datos PostgreSQL:", err);
        throw err;
      }
    }
  })();

  return initPromise;
}

async function ensureInitialized() {
  if (!isInitialized) {
    await initDatabase();
  }
}

async function seedAndMigrateFromLegacy(p) {
  const notesCount = await p.query("SELECT COUNT(*) FROM olfactory_notes");
  if (parseInt(notesCount.rows[0].count, 10) === 0) {
    const dbPath = path.join(__dirname, "database.js");
    let legacyData = null;
    try {
      const { DEFAULT_DATA, DB_PATH } = require("./database");
      if (fs.existsSync(DB_PATH)) {
        legacyData = JSON.parse(fs.readFileSync(DB_PATH, "utf-8"));
      } else {
        legacyData = DEFAULT_DATA;
      }
    } catch {
      // Ignorar si no existe
    }

    if (legacyData) {
      // Insertar notas olfativas
      for (const note of legacyData.olfactoryNotes || []) {
        await p.query(
          "INSERT INTO olfactory_notes (id, name, family, description) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING",
          [note.id, note.name, note.family, note.description]
        );
      }

      // Insertar productos base
      for (const prod of legacyData.products || []) {
        await p.query(
          "INSERT INTO base_products (id, name, brand, unit, base_price, category, gender, description, notes) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (id) DO NOTHING",
          [prod.id, prod.name, prod.brand, prod.unit, prod.basePrice, prod.category, prod.gender, prod.description, JSON.stringify(prod.notes || [])]
        );
      }

      // Insertar cadenas
      for (const chain of legacyData.chains || []) {
        await p.query(
          "INSERT INTO chains (id, name) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING",
          [chain.id, chain.name]
        );
      }

      // Migrar usuarios si existen en db.json
      for (const user of legacyData.users || []) {
        await p.query(
          `INSERT INTO users (id, name, email, password_hash, google_id, picture, role, favorites, scent_preferences, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           ON CONFLICT (email) DO NOTHING`,
          [
            user.id,
            user.name,
            user.email,
            user.passwordHash || null,
            user.googleId || null,
            user.picture || null,
            user.role || "customer",
            JSON.stringify(user.favorites || []),
            user.scentPreferences ? JSON.stringify(user.scentPreferences) : null,
            user.createdAt || new Date().toISOString(),
          ]
        );
      }
    }

    // Migrar productos escaneados desde catalog.sqlite si existe
    const sqlitePath = path.resolve(__dirname, "..", env.sqlitePath);
    if (fs.existsSync(sqlitePath)) {
      try {
        const { DatabaseSync } = require("node:sqlite");
        const sqliteDb = new DatabaseSync(sqlitePath);
        const rows = sqliteDb.prepare("SELECT * FROM scraped_products").all();
        for (const row of rows) {
          let rawJson = {};
          try {
            rawJson = row.raw_json ? JSON.parse(row.raw_json) : {};
          } catch {
            rawJson = {};
          }
          await p.query(
            `INSERT INTO scraped_products (
              source, sku, brand, name, price, currency, presentation, image_url, available, product_url, raw_json, first_seen_at, last_seen_at
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
             ON CONFLICT (source, sku) DO UPDATE SET
               brand = EXCLUDED.brand, name = EXCLUDED.name, price = EXCLUDED.price, currency = EXCLUDED.currency,
               presentation = EXCLUDED.presentation, image_url = EXCLUDED.image_url, available = EXCLUDED.available,
               product_url = EXCLUDED.product_url, raw_json = EXCLUDED.raw_json, last_seen_at = EXCLUDED.last_seen_at`,
            [
              row.source,
              row.sku,
              row.brand || null,
              row.name,
              row.price ?? null,
              row.currency || "CLP",
              row.presentation || null,
              row.image_url || null,
              Boolean(row.available),
              row.product_url,
              JSON.stringify(rawJson),
              row.first_seen_at || new Date().toISOString(),
              row.last_seen_at || new Date().toISOString(),
            ]
          );
        }
      } catch (err) {
        console.warn("No se pudo migrar automáticamente catalog.sqlite:", err.message);
      }
    }
  }
}

function seedMemoryFromLegacy() {
  if (loadPersistentFallback()) return;
  try {
    const { DEFAULT_DATA, DB_PATH } = require("./database");
    let legacyData = DEFAULT_DATA;
    if (fs.existsSync(DB_PATH)) {
      legacyData = JSON.parse(fs.readFileSync(DB_PATH, "utf-8"));
    }
    memoryStore.olfactoryNotes = legacyData.olfactoryNotes || DEFAULT_DATA.olfactoryNotes;
    memoryStore.baseProducts = legacyData.products || DEFAULT_DATA.products;
    memoryStore.chains = legacyData.chains || DEFAULT_DATA.chains;
    memoryStore.users = legacyData.users || [];
    savePersistentFallback();
  } catch {
    // Usar defaults
  }
}

// Emulador mínimo para memoria si PostgreSQL no está disponible
function memoryQuery(text, params = []) {
  const sql = text.trim();
  if (sql.includes("INSERT INTO analytics_outbound_clicks")) {
    memoryStore.outboundClicks.push({ store_id: params[0], product_id: params[1], page: params[2], occurred_at: new Date().toISOString() });
    savePersistentFallback();
    return { rows: [] };
  }
  if (sql.includes("FROM analytics_outbound_clicks")) {
    const [since30, since7, until] = params.map(value => new Date(value).getTime());
    const groups = new Map();
    for (const event of memoryStore.outboundClicks) {
      const time = new Date(event.occurred_at).getTime();
      if (time < since30 || time > until) continue;
      for (const dimension of ["store_id", "product_id"]) {
        const key = `${dimension}:${event[dimension]}`;
        const row = groups.get(key) || { [dimension]: event[dimension], clicks_7: 0, clicks_30: 0, affiliate_7: 0, affiliate_30: 0 };
        row.clicks_30++;
        if (time >= since7) row.clicks_7++;
        if (event.store_id === "mercadolibre") {
          row.affiliate_30++;
          if (time >= since7) row.affiliate_7++;
        }
        groups.set(key, row);
      }
    }
    return { rows: [...groups.values()] };
  }
  if (sql.startsWith("SELECT COUNT(*) FROM olfactory_notes")) {
    return { rows: [{ count: String(memoryStore.olfactoryNotes.length) }] };
  }
  if (sql.includes("FROM olfactory_notes")) {
    return { rows: memoryStore.olfactoryNotes };
  }
  if (sql.includes("FROM base_products")) {
    return {
      rows: memoryStore.baseProducts.map((p) => ({
        id: p.id,
        name: p.name,
        brand: p.brand,
        unit: p.unit,
        base_price: p.basePrice,
        category: p.category,
        gender: p.gender,
        description: p.description,
        notes: p.notes,
      })),
    };
  }
  if (sql.includes("FROM chains")) {
    return { rows: memoryStore.chains };
  }
  if (sql.includes("FROM users WHERE LOWER(email) = LOWER($1)")) {
    const email = params[0]?.toLowerCase();
    const user = memoryStore.users.find((u) => u.email.toLowerCase() === email);
    return { rows: user ? [userToPgRow(user)] : [] };
  }
  if (sql.includes("FROM users WHERE id = $1")) {
    const user = memoryStore.users.find((u) => u.id === params[0]);
    return { rows: user ? [userToPgRow(user)] : [] };
  }
  if (sql.includes("new_last_7_days") && sql.includes("FROM users")) {
    const [todayStart, tomorrowStart, weekAgo] = params.map((value) => new Date(value).getTime());
    const created = memoryStore.users.map((user) => new Date(user.created_at || user.createdAt || Date.now()).getTime());
    return {
      rows: [{
        total: created.length,
        new_today: created.filter((time) => time >= todayStart && time < tomorrowStart).length,
        new_last_7_days: created.filter((time) => time >= weekAgo).length,
      }],
    };
  }
  if (sql.includes("AS day") && sql.includes("FROM analytics_events")) {
    const since = new Date(params[0]).getTime();
    const counts = new Map();
    for (const event of memoryStore.analyticsEvents) {
      if (new Date(event.occurred_at).getTime() < since) continue;
      const day = new Date(event.occurred_at).toISOString().slice(0, 10);
      counts.set(day, (counts.get(day) || 0) + 1);
    }
    return { rows: [...counts].map(([day, views]) => ({ day, views })) };
  }
  if (sql.includes("unique_pages") && sql.includes("FROM analytics_events")) {
    const [from, to] = params.map((value) => new Date(value).getTime());
    const pages = new Map();
    for (const event of memoryStore.analyticsEvents) {
      const time = new Date(event.occurred_at).getTime();
      if (time < from || time >= to) continue;
      const current = pages.get(event.page) || { page: event.page, views: 0, first: time };
      current.views += 1;
      current.first = Math.min(current.first, time);
      pages.set(event.page, current);
    }
    const rows = [...pages.values()]
      .sort((a, b) => b.views - a.views || a.first - b.first || String(a.page).localeCompare(String(b.page)))
      .slice(0, 5)
      .map(({ page, views }) => ({ page, views, unique_pages: pages.size }));
    return { rows };
  }
  if (sql.includes("SELECT created_at FROM users")) {
    return { rows: memoryStore.users.map(user => ({ created_at: user.created_at || user.createdAt || new Date().toISOString() })) };
  }
  if (sql.includes("INSERT INTO analytics_events")) {
    memoryStore.analyticsEvents.push({ event_type: params[0], page: params[1], occurred_at: new Date().toISOString() });
    savePersistentFallback();
    return { rows: [] };
  }
  if (sql.includes("FROM analytics_events WHERE occurred_at")) {
    const since = new Date(params[0]).getTime();
    return { rows: memoryStore.analyticsEvents.filter(event => new Date(event.occurred_at).getTime() >= since) };
  }
  if (sql.includes("INSERT INTO reviews")) {
    const nextId = memoryStore.reviews.reduce((max, review) => Math.max(max, Number(review.id)), 0) + 1;
    const review = { id: String(nextId), name: params[0], body: params[1], approved: false, created_at: new Date().toISOString() };
    memoryStore.reviews.push(review);
    savePersistentFallback();
    return { rows: [review] };
  }
  if (sql.includes("FROM reviews WHERE approved = ")) {
    const approved = sql.includes("approved = true");
    const rows = memoryStore.reviews
      .filter(review => review.approved === approved)
      .sort((a, b) => (approved ? b.created_at.localeCompare(a.created_at) : a.created_at.localeCompare(b.created_at)));
    return { rows: params[0] ? rows.slice(0, params[0]) : rows };
  }
  if (sql.includes("UPDATE reviews SET approved = true WHERE id = $1")) {
    const review = memoryStore.reviews.find(item => item.id === String(params[0]));
    if (review) review.approved = true;
    savePersistentFallback();
    return { rows: review ? [review] : [], rowCount: review ? 1 : 0 };
  }
  if (sql.includes("DELETE FROM reviews WHERE id = $1")) {
    const before = memoryStore.reviews.length;
    memoryStore.reviews = memoryStore.reviews.filter(item => item.id !== String(params[0]));
    savePersistentFallback();
    return { rows: [], rowCount: before - memoryStore.reviews.length };
  }
  if (sql.includes("FROM app_metadata WHERE starts_with(key, $1)")) {
    return { rows: [...memoryStore.appMetadata.entries()]
      .filter(([key]) => key.startsWith(params[0]))
      .map(([key, value]) => ({ key, value })) };
  }
  if (sql.includes("FROM app_metadata WHERE key = $1")) {
    const value = memoryStore.appMetadata.get(params[0]);
    return { rows: value === undefined ? [] : [{ value }] };
  }
  if (sql.includes("INSERT INTO app_metadata")) {
    if (sql.includes("DO NOTHING") && memoryStore.appMetadata.has(params[0])) return { rows: [] };
    memoryStore.appMetadata.set(params[0], params[1]);
    savePersistentFallback();
    return { rows: sql.includes("RETURNING key") ? [{ key: params[0] }] : [] };
  }
  if (sql.includes("INSERT INTO users")) {
    const hasGoogleFields = sql.includes("google_id");
    const user = {
      id: params[0],
      name: params[1],
      email: params[2],
      password_hash: params[3],
      google_id: hasGoogleFields ? params[4] : null,
      picture: hasGoogleFields ? params[5] : null,
      role: hasGoogleFields ? params[6] : params[4],
      favorites: hasGoogleFields ? (params[7] ? JSON.parse(params[7]) : []) : (params[5] ? JSON.parse(params[5]) : []),
      scent_preferences: hasGoogleFields ? (params[8] ? JSON.parse(params[8]) : null) : (params[6] ? JSON.parse(params[6]) : null),
      created_at: hasGoogleFields ? params[9] : params[7],
    };
    memoryStore.users.push(user);
    savePersistentFallback();
    return { rows: [userToPgRow(user)] };
  }
  if (sql.includes("UPDATE users SET city = $2 WHERE id = $1")) {
    const user = memoryStore.users.find((u) => u.id === params[0]);
    if (user) user.city = params[1] ? JSON.parse(params[1]) : null;
    if (user) savePersistentFallback();
    return { rows: user ? [userToPgRow(user)] : [] };
  }
  if (sql.includes("UPDATE users SET name = $2 WHERE id = $1")) {
    const user = memoryStore.users.find((u) => u.id === params[0]);
    if (user) user.name = params[1];
    if (user) savePersistentFallback();
    return { rows: user ? [userToPgRow(user)] : [] };
  }
  if (sql.includes("UPDATE users SET password_hash = $2 WHERE id = $1")) {
    const user = memoryStore.users.find((u) => u.id === params[0]);
    if (user) user.password_hash = params[1];
    if (user) savePersistentFallback();
    return { rows: user ? [userToPgRow(user)] : [] };
  }
  if (sql.includes("UPDATE users SET session_version = session_version + 1 WHERE id = $1")) {
    const user = memoryStore.users.find((u) => u.id === params[0]);
    if (user) user.session_version = Number(user.session_version || user.sessionVersion || 0) + 1;
    if (user) savePersistentFallback();
    return { rows: user ? [{ session_version: user.session_version }] : [] };
  }
  if (sql.includes("DELETE FROM users WHERE id = $1")) {
    const index = memoryStore.users.findIndex((u) => u.id === params[0]);
    if (index >= 0) memoryStore.users.splice(index, 1);
    if (index >= 0) savePersistentFallback();
    return { rows: [], rowCount: index >= 0 ? 1 : 0 };
  }
  if (sql.includes("UPDATE users SET favorites = $2 WHERE id = $1")) {
    const user = memoryStore.users.find((u) => u.id === params[0]);
    if (user) user.favorites = params[1] ? JSON.parse(params[1]) : [];
    if (user) savePersistentFallback();
    return { rows: user ? [userToPgRow(user)] : [] };
  }
  if (sql.includes("UPDATE users SET scent_preferences = $2 WHERE id = $1")) {
    const user = memoryStore.users.find((u) => u.id === params[0]);
    if (user) user.scent_preferences = params[1] ? JSON.parse(params[1]) : null;
    if (user) savePersistentFallback();
    return { rows: user ? [userToPgRow(user)] : [] };
  }
  if (sql.includes("UPDATE users SET google_id =")) {
    const user = memoryStore.users.find((u) => u.id === params[params.length - 1]);
    if (user) {
      if (params[0]) user.google_id = params[0];
      if (params[1]) user.picture = params[1];
      savePersistentFallback();
    }
    return { rows: user ? [userToPgRow(user)] : [] };
  }
  if (sql.includes('AS "mockPrice"') && sql.includes("FROM scraped_products WHERE source = $1")) {
    const [source, limit = 10000] = params;
    const rows = Array.from(memoryStore.scrapedProducts.values())
      .filter((p) => p.source === source)
      .slice(0, limit)
      .map((p) => ({
        source: p.source,
        sku: p.sku,
        brand: p.brand,
        name: p.name,
        price: p.price,
        presentation: p.presentation,
        imageUrl: p.image_url ?? p.imageUrl,
        available: p.available,
        url: p.product_url ?? p.url,
        description: p.description ?? null,
        mockPrice: Boolean((typeof p.raw_json === "string" ? JSON.parse(p.raw_json) : p.raw_json)?.mockPrice),
      }));
    return { rows };
  }
  if (sql.includes("FROM scraped_products GROUP BY source")) {
    const bySource = new Map();
    for (const p of memoryStore.scrapedProducts.values()) {
      const current = bySource.get(p.source) || { count: 0, lastSeenAt: "" };
      current.count += 1;
      if (String(p.last_seen_at || "") > current.lastSeenAt) current.lastSeenAt = String(p.last_seen_at || "");
      bySource.set(p.source, current);
    }
    return { rows: [...bySource].map(([source, { count, lastSeenAt }]) => ({ source, fingerprint: `${count}|${lastSeenAt}` })) };
  }
  // El respaldo en memoria no guarda snapshots ni perfumes de una sola tienda.
  if (sql.includes("catalog_snapshots") || sql.includes("catalog_singles")) {
    return { rows: [] };
  }
  if (sql.includes("FROM scraped_products WHERE source = $1")) {
    const source = params[0];
    const limit = params[1] || 10000;
    const list = Array.from(memoryStore.scrapedProducts.values())
      .filter((p) => p.source === source)
      .slice(0, limit);
    return { rows: list };
  }
  if (sql.includes("LAG(price)") && sql.includes("FROM price_history")) {
    const grouped = new Map();
    for (const row of memoryStore.priceHistory.values()) {
      if (!row.available || !(row.price > 0)) continue;
      const key = `${row.source}:${row.sku}`;
      const rows = grouped.get(key) || [];
      rows.push(row);
      grouped.set(key, rows);
    }
    return { rows: [...grouped.values()].map(rows => {
      rows.sort((a, b) => String(b.observed_on).localeCompare(String(a.observed_on)));
      return { ...rows[0], previous_price: rows[1]?.price ?? null };
    }) };
  }
  if (sql.includes("FROM price_history WHERE source = $1 AND sku = $2")) {
    const [source, sku, days] = params;
    const cutoff = new Date();
    cutoff.setUTCDate(cutoff.getUTCDate() - Number(days || 30));
    return {
      rows: Array.from([...memoryStore.priceHistory.values()]
        .filter((entry) => entry.source === source && entry.sku === sku && new Date(entry.observed_on) >= cutoff)
        .reduce((latestByDay, entry) => {
          const current = latestByDay.get(entry.observed_on);
          if (!current || new Date(entry.observed_at) > new Date(current.observed_at)) latestByDay.set(entry.observed_on, entry);
          return latestByDay;
        }, new Map()).values())
        .sort((a, b) => a.observed_on.localeCompare(b.observed_on)),
    };
  }
  if (sql.includes("PERCENTILE_CONT") && sql.includes("FROM price_history")) {
    const [days, excludeRecentDays, minDays, maxPrice] = params.map(Number);
    const dayStart = (offset) => {
      const date = new Date();
      date.setUTCHours(0, 0, 0, 0);
      date.setUTCDate(date.getUTCDate() - offset);
      return date;
    };
    const from = dayStart(days);
    const until = dayStart(excludeRecentDays);
    const latestByDay = new Map();
    for (const entry of [...memoryStore.priceHistory.values()]) {
      const day = new Date(entry.observed_on);
      if (day < from || day >= until || !(entry.price < maxPrice)) continue;
      const key = `${entry.source}\u0000${entry.sku}\u0000${entry.observed_on}`;
      const current = latestByDay.get(key);
      if (!current || new Date(entry.observed_at) > new Date(current.observed_at)) latestByDay.set(key, entry);
    }
    const pricesByOffer = new Map();
    for (const entry of latestByDay.values()) {
      const key = `${entry.source}\u0000${entry.sku}`;
      if (!pricesByOffer.has(key)) pricesByOffer.set(key, { source: entry.source, sku: entry.sku, prices: [] });
      pricesByOffer.get(key).prices.push(Number(entry.price));
    }
    const rows = [];
    for (const { source, sku, prices } of pricesByOffer.values()) {
      if (prices.length < minDays) continue;
      const sorted = prices.sort((a, b) => a - b);
      const middle = Math.floor(sorted.length / 2);
      const refPrice = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
      rows.push({ source, sku, refPrice, minPrice: sorted[0], days: sorted.length });
    }
    return { rows };
  }
  if (sql.includes("DELETE FROM price_history WHERE source = $1")) {
    const [source, days] = params;
    const cutoff = new Date();
    cutoff.setUTCDate(cutoff.getUTCDate() - Number(days));
    const cutoffKey = cutoff.toISOString().slice(0, 10);
    let rowCount = 0;
    for (const [key, entry] of memoryStore.priceHistory) {
      if (entry.source === source && String(entry.observed_on).slice(0, 10) < cutoffKey) {
        memoryStore.priceHistory.delete(key);
        rowCount += 1;
      }
    }
    if (rowCount) savePersistentFallback();
    return { rows: [], rowCount };
  }
  if (sql.includes("INSERT INTO price_history")) {
    const rows = [];
    for (let offset = 0; offset < params.length; offset += 7) {
      const values = params.slice(offset, offset + 7);
      const entry = {
        source: values[0],
        sku: values[1],
        observed_on: values[2],
        price: values[3],
        currency: values[4],
        available: values[5],
        observed_at: values[6],
      };
      memoryStore.priceHistory.set(`${entry.source}:${entry.sku}:${entry.observed_on}`, entry);
      rows.push(entry);
    }
    savePersistentFallback();
    return { rows };
  }
  if (sql.includes("INSERT INTO scraped_products")) {
    const rows = [];
    for (let offset = 0; offset < params.length; offset += 14) {
      const values = params.slice(offset, offset + 14);
      const key = `${values[0]}:${values[1]}`;
      const prod = {
        source: values[0],
        sku: values[1],
        brand: values[2],
        name: values[3],
        price: values[4],
        currency: values[5],
        presentation: values[6],
        image_url: values[7],
        available: values[8],
        product_url: values[9],
        description: values[10] || null,
        raw_json: values[11] ? JSON.parse(values[11]) : {},
        first_seen_at: values[12],
        last_seen_at: values[13],
      };
      memoryStore.scrapedProducts.set(key, prod);
      rows.push(prod);
    }
    savePersistentFallback();
    return { rows };
  }
  if (sql.includes("DELETE FROM scraped_products WHERE source = $1")) {
    const source = params[0];
    for (const [key, val] of memoryStore.scrapedProducts.entries()) {
      if (val.source === source) memoryStore.scrapedProducts.delete(key);
    }
    savePersistentFallback();
    return { rows: [] };
  }
  return { rows: [] };
}

function userToPgRow(u) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    password_hash: u.password_hash || u.passwordHash,
    google_id: u.google_id || u.googleId || null,
    picture: u.picture || null,
    role: u.role || "customer",
    session_version: Number(u.session_version || u.sessionVersion || 0),
    favorites: typeof u.favorites === "string" ? JSON.parse(u.favorites) : (u.favorites || []),
    scent_preferences: typeof u.scent_preferences === "string" ? JSON.parse(u.scent_preferences) : (u.scent_preferences || u.scentPreferences || null),
    created_at: u.created_at || u.createdAt || new Date().toISOString(),
  };
}

module.exports = {
  query,
  transaction,
  initDatabase,
  getPool,
};
