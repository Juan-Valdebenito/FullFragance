ALTER TABLE own_price_daily ADD COLUMN IF NOT EXISTS observation_origin TEXT NOT NULL DEFAULT 'scrape';

CREATE EXTENSION IF NOT EXISTS pg_trgm;
ALTER TABLE own_perfume_inventory ADD COLUMN IF NOT EXISTS search_name TEXT GENERATED ALWAYS AS (
  regexp_replace(regexp_replace(normalize(lower(coalesce(brand,'') || ' ' || name || ' ' || coalesce(presentation,'')), NFD),
    '[̀-ͯ]', '', 'g'), '[^a-z0-9]+', ' ', 'g')
) STORED;
CREATE INDEX IF NOT EXISTS own_perfume_inventory_search_trgm
  ON own_perfume_inventory USING gin(search_name gin_trgm_ops);
