const { query } = require('./pgDatabase');
const santiagoDay = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' });

// Run BEFORE catalog replacement: the legacy single-store pruning deletes history.
// Never invent an old list price/payment modality, or replace native observations.
async function backfillHistory(source = null, run = query, day = santiagoDay()) {
  const result = await run(`INSERT INTO own_price_daily
    (source,sku,observed_on,price,list_price,available,price_condition,observation_origin)
    SELECT source,sku,observed_on,price,NULL,available,'unknown','backfill' FROM price_history
    WHERE ($1::text IS NULL OR source=$1) AND currency='CLP' AND price>0
      AND observed_on >= $2::date-29 AND observed_on <= $2::date
    ON CONFLICT(source,sku,observed_on) DO NOTHING`, [source, day]);
  return result.rowCount;
}

// Bounded per-SKU diagnostics, with a complete per-store summary.
async function historyCoverage({ source = null, offset = 0, limit = 100 } = {}) {
  offset = Math.max(0, Number.parseInt(offset, 10) || 0);
  limit = Math.max(1, Math.min(200, Number.parseInt(limit, 10) || 100));
  const day = santiagoDay();
  const base = `FROM price_history WHERE currency='CLP' AND price>0
    AND observed_on >= $1::date-29 AND observed_on<$1::date AND ($2::text IS NULL OR source=$2)
    GROUP BY source,sku`;
  const [summary, skus] = await Promise.all([
    query(`WITH coverage AS (SELECT source,sku,count(*)::int AS days,
      count(*) FILTER(WHERE available)::int AS purchasable_days ${base})
      SELECT source,count(*)::int AS skus,sum(days)::int AS observations,
        count(*) FILTER(WHERE purchasable_days>=7)::int AS skus_with_seven_days,
        min(days)::int AS min_days,max(days)::int AS max_days FROM coverage GROUP BY source ORDER BY source`, [day, source]),
    query(`SELECT source,sku,count(*)::int AS days,count(*) FILTER(WHERE available)::int AS purchasable_days,
      min(observed_on)::text AS first_day,max(observed_on)::text AS last_day,
      count(*) OVER()::int AS total_skus ${base} ORDER BY source,sku LIMIT $3 OFFSET $4`, [day, source, limit, offset]),
  ]);
  return { asOf: day, summary: summary.rows, skus: skus.rows, offset, limit,
    note: 'Historial legado previo a hoy; los singles perdían su historial al podarse y comienzan a acumularlo desde deploy.' };
}

module.exports = { backfillHistory, historyCoverage };
