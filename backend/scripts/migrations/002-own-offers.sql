-- Observation-only data; no joins to comparator membership or publication jobs.
ALTER TABLE scraped_products ADD COLUMN IF NOT EXISTS list_price INTEGER;
ALTER TABLE scraped_products ADD COLUMN IF NOT EXISTS price_origin TEXT;
ALTER TABLE scraped_products ADD COLUMN IF NOT EXISTS price_condition TEXT;
ALTER TABLE scraped_products ADD COLUMN IF NOT EXISTS list_price_verified BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS own_offer_runs (
  id UUID PRIMARY KEY, source TEXT NOT NULL, observed_on DATE NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(), finished_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'running', scanned INTEGER NOT NULL DEFAULT 0,
  unique_skus INTEGER NOT NULL DEFAULT 0, eligible INTEGER NOT NULL DEFAULT 0,
  with_list_price INTEGER NOT NULL DEFAULT 0, announced INTEGER NOT NULL DEFAULT 0,
  validated INTEGER NOT NULL DEFAULT 0, new_candidates INTEGER NOT NULL DEFAULT 0,
  excluded_flags JSONB NOT NULL DEFAULT '{}', error TEXT
);
CREATE INDEX IF NOT EXISTS own_offer_runs_day ON own_offer_runs(observed_on, source);
-- One compact staged row per SKU, replaced on repeated pages. Failed runs never
-- replace inventory/history; staging is purged on completion and after crashes.
CREATE TABLE IF NOT EXISTS own_offer_stage (
  run_id UUID NOT NULL REFERENCES own_offer_runs(id) ON DELETE CASCADE,
  sku TEXT NOT NULL, payload JSONB NOT NULL, PRIMARY KEY(run_id, sku)
);
CREATE TABLE IF NOT EXISTS own_perfume_inventory (
  source TEXT NOT NULL, sku TEXT NOT NULL, brand TEXT, name TEXT NOT NULL,
  presentation TEXT, volume NUMERIC, concentration TEXT, image_url TEXT, product_url TEXT,
  available BOOLEAN NOT NULL, price INTEGER, list_price INTEGER,
  price_origin TEXT NOT NULL, price_condition TEXT NOT NULL, list_price_verified BOOLEAN NOT NULL,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(), last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  run_id UUID NOT NULL, PRIMARY KEY(source, sku)
);
CREATE TABLE IF NOT EXISTS own_price_daily (
  source TEXT NOT NULL, sku TEXT NOT NULL, observed_on DATE NOT NULL,
  price INTEGER, list_price INTEGER, available BOOLEAN NOT NULL,
  price_condition TEXT NOT NULL, PRIMARY KEY(source, sku, observed_on)
);
CREATE INDEX IF NOT EXISTS own_price_daily_day ON own_price_daily(observed_on);
CREATE TABLE IF NOT EXISTS own_offer_candidates (
  source TEXT NOT NULL, sku TEXT NOT NULL, price INTEGER NOT NULL,
  list_price INTEGER NOT NULL, prior_min INTEGER, prior_days INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('announced_unvalidated', 'validated')),
  review_required BOOLEAN NOT NULL, first_detected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_detected_at TIMESTAMPTZ NOT NULL DEFAULT now(), run_id UUID NOT NULL,
  PRIMARY KEY(source, sku, price)
);
