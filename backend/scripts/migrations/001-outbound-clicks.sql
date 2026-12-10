-- Aditiva e idempotente; no modifica analytics_events ni datos existentes.
CREATE TABLE IF NOT EXISTS analytics_outbound_clicks (
  id BIGSERIAL PRIMARY KEY,
  store_id VARCHAR(100) NOT NULL,
  product_id VARCHAR(255) NOT NULL,
  page VARCHAR(30) NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_outbound_clicks_occurred_at
  ON analytics_outbound_clicks (occurred_at DESC);
