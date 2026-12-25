const { query, transaction } = require('./pgDatabase');
const { eligibility, normalizePrices } = require('../models/ownOffers');
const { backfillHistory } = require('./ownHistoryBackfill');

async function startRun(job) {
  const day = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' });
  await backfillHistory(job.source, query, day);
  await query(`INSERT INTO own_offer_runs(id, source, observed_on) VALUES ($1,$2,$3)`, [job.id, job.source, day]);
  // Bound abandoned staging after a process restart. Running scrapes are far shorter than a day.
  await query(`DELETE FROM own_offer_stage WHERE run_id IN
    (SELECT id FROM own_offer_runs WHERE started_at < now() - interval '1 day')`);
}

async function stagePage(job, products) {
  for (let offset = 0; offset < products.length; offset += 250) {
    const rows = [...new Map(products.slice(offset, offset + 250).filter(p => p.sku).map(p => {
      const classification = eligibility(p);
      const payload = classification.eligible ? {
        ...classification, ...normalizePrices(p), brand: p.brand || null, name: p.name,
        presentation: p.presentation || null, image_url: p.imageUrl || null, product_url: p.url || null,
        available: Boolean(p.available), price: Number.isSafeInteger(p.price) && p.price > 0 ? p.price : null,
      } : classification;
      return [String(p.sku), { sku: String(p.sku), payload }];
    })).values()];
    await query(`INSERT INTO own_offer_stage(run_id,sku,payload)
      SELECT $1,sku,payload FROM jsonb_to_recordset($2::jsonb) AS x(sku text,payload jsonb)
      ON CONFLICT(run_id,sku) DO UPDATE SET payload=EXCLUDED.payload`, [job.id, JSON.stringify(rows)]);
  }
}

async function finishRun(job) {
  return transaction(async run => {
    const { rows: [meta] } = await run('SELECT observed_on::text AS day FROM own_offer_runs WHERE id=$1', [job.id]);
    if (!meta) throw new Error('Observation run missing');
    const args = [job.id, job.source, meta.day];
    await run(`UPDATE own_perfume_inventory SET available=false WHERE source=$1`, [job.source]);
    await run(`INSERT INTO own_perfume_inventory(source,sku,brand,name,presentation,volume,concentration,
        image_url,product_url,available,price,list_price,price_origin,price_condition,list_price_verified,run_id)
      SELECT $2,s.sku,x.brand,x.name,x.presentation,x.volume,x.concentration,x.image_url,x.product_url,
        x.available,x.price,x.list_price,x.price_origin,x.price_condition,x.list_price_verified,$1
      FROM own_offer_stage s CROSS JOIN LATERAL jsonb_to_record(s.payload) AS x(
        eligible boolean,brand text,name text,presentation text,volume numeric,concentration text,
        image_url text,product_url text,available boolean,price integer,list_price integer,
        price_origin text,price_condition text,list_price_verified boolean)
      WHERE s.run_id=$1 AND x.eligible
      ON CONFLICT(source,sku) DO UPDATE SET brand=EXCLUDED.brand,name=EXCLUDED.name,
        presentation=EXCLUDED.presentation,volume=EXCLUDED.volume,concentration=EXCLUDED.concentration,
        image_url=EXCLUDED.image_url,product_url=EXCLUDED.product_url,available=EXCLUDED.available,
        price=EXCLUDED.price,list_price=EXCLUDED.list_price,price_origin=EXCLUDED.price_origin,
        price_condition=EXCLUDED.price_condition,list_price_verified=EXCLUDED.list_price_verified,
        last_seen_at=now(),run_id=EXCLUDED.run_id`, args.slice(0, 2));

    // Today's value is deliberately excluded, including earlier syncs today.
    const { rows: [counts] } = await run(`WITH candidates AS (
      SELECT i.*,h.prior_min,h.prior_days,
        CASE WHEN h.prior_days>=7 AND i.price::bigint*2<=h.prior_min
          THEN 'validated' ELSE 'announced_unvalidated' END AS candidate_status
      FROM own_perfume_inventory i LEFT JOIN LATERAL (
        SELECT min(price) AS prior_min,count(*)::integer AS prior_days FROM own_price_daily d
        WHERE d.source=i.source AND d.sku=i.sku AND d.observed_on >= $3::date-30
          AND d.observed_on < $3::date AND d.available AND d.price>0
          AND (d.price_condition=i.price_condition OR
            (d.observation_origin='backfill' AND i.price_condition IN ('internet','unknown')))
      ) h ON true WHERE i.source=$2 AND i.run_id=$1 AND i.available AND i.price>0
        AND i.list_price_verified AND i.price::bigint*2<=i.list_price
    ), inserted AS (
      INSERT INTO own_offer_candidates(source,sku,price,list_price,prior_min,prior_days,status,review_required,run_id)
      SELECT source,sku,price,list_price,prior_min,prior_days,candidate_status,
        price::bigint*5<list_price,$1 FROM candidates
      ON CONFLICT(source,sku,price) DO NOTHING RETURNING 1
    ) SELECT (SELECT count(*) FROM candidates)::integer AS announced,
      (SELECT count(*) FROM candidates WHERE candidate_status='validated')::integer AS validated,
      (SELECT count(*) FROM inserted)::integer AS new_candidates`, args);
    // Refresh evidence/status without moving first_detected_at or counting repeats as new.
    await run(`UPDATE own_offer_candidates c SET status=CASE WHEN h.days>=7 AND c.price::bigint*2<=h.minimum
        THEN 'validated' ELSE 'announced_unvalidated' END, prior_min=h.minimum,prior_days=h.days,
        list_price=i.list_price,review_required=c.price::bigint*5<i.list_price,last_detected_at=now(),run_id=$1
      FROM own_perfume_inventory i CROSS JOIN LATERAL (
        SELECT min(d.price) AS minimum,count(*)::integer AS days FROM own_price_daily d
        WHERE d.source=i.source AND d.sku=i.sku AND d.observed_on >= $3::date-30 AND d.observed_on<$3::date
          AND d.available AND d.price>0 AND (d.price_condition=i.price_condition OR
            (d.observation_origin='backfill' AND i.price_condition IN ('internet','unknown')))
      ) h WHERE c.source=i.source AND c.sku=i.sku AND c.price=i.price AND i.run_id=$1 AND i.source=$2
        AND i.available AND i.list_price_verified AND i.price::bigint*2<=i.list_price`, args);
    await run(`INSERT INTO own_price_daily(source,sku,observed_on,price,list_price,available,price_condition)
      SELECT source,sku,$3,price,list_price,available,price_condition FROM own_perfume_inventory WHERE source=$2 AND run_id=$1
      ON CONFLICT(source,sku,observed_on) DO UPDATE SET price=EXCLUDED.price,list_price=EXCLUDED.list_price,
        available=EXCLUDED.available,price_condition=EXCLUDED.price_condition,observation_origin='scrape'`, args);
    await run(`UPDATE own_offer_runs SET status='completed',finished_at=now(),scanned=$2,
      unique_skus=(SELECT count(*) FROM own_offer_stage WHERE run_id=$1),
      eligible=(SELECT count(*) FROM own_perfume_inventory WHERE run_id=$1),
      with_list_price=(SELECT count(*) FROM own_perfume_inventory WHERE run_id=$1 AND list_price IS NOT NULL),
      excluded_flags=(SELECT coalesce(jsonb_object_agg(reason,n),'{}') FROM (
        SELECT payload->>'reason' AS reason,count(*) AS n FROM own_offer_stage
        WHERE run_id=$1 AND NOT (payload->>'eligible')::boolean GROUP BY payload->>'reason') f),
      announced=$3,validated=$4,new_candidates=$5 WHERE id=$1`,
    [job.id, job.scanned, counts.announced, counts.validated, counts.new_candidates]);
    await run('DELETE FROM own_offer_stage WHERE run_id=$1', [job.id]);
    // Exactly 30 daily slots, today included; purge all stores even if one stops syncing.
    await run('DELETE FROM own_price_daily WHERE observed_on < $1::date-29', [meta.day]);
    return counts;
  });
}

async function failRun(job, error) {
  await transaction(async run => {
    await run(`UPDATE own_offer_runs SET status='failed',finished_at=now(),scanned=$2,error=$3,
      unique_skus=(SELECT count(*) FROM own_offer_stage WHERE run_id=$1),
      eligible=(SELECT count(*) FROM own_offer_stage WHERE run_id=$1 AND (payload->>'eligible')::boolean),
      with_list_price=(SELECT count(*) FROM own_offer_stage WHERE run_id=$1 AND payload->>'list_price' IS NOT NULL)
      WHERE id=$1`, [job.id, job.scanned, String(error.message).slice(0, 500)]);
    await run('DELETE FROM own_offer_stage WHERE run_id=$1', [job.id]);
  });
}

async function observationReport() {
  const [runs, daily, candidates] = await Promise.all([
    query(`SELECT * FROM own_offer_runs WHERE observed_on >= (now() AT TIME ZONE 'America/Santiago')::date-29 ORDER BY started_at DESC LIMIT 1000`),
    query(`SELECT DISTINCT ON (observed_on,source) observed_on,source,scanned,unique_skus,eligible,
      with_list_price,announced,validated,
      sum(new_candidates) OVER (PARTITION BY observed_on,source)::integer AS new_candidates,finished_at FROM own_offer_runs
      WHERE status='completed' AND observed_on >= (now() AT TIME ZONE 'America/Santiago')::date-29
      ORDER BY observed_on DESC,source,finished_at DESC`),
    query(`SELECT c.*,i.name,i.brand,i.product_url,i.image_url,i.price_condition FROM own_offer_candidates c
      JOIN own_perfume_inventory i ON i.source=c.source AND i.sku=c.sku AND i.price=c.price AND i.run_id=c.run_id
      JOIN own_offer_runs r ON r.id=c.run_id AND r.status='completed'
      WHERE c.status='validated' AND i.available AND r.observed_on=(now() AT TIME ZONE 'America/Santiago')::date
        AND NOT EXISTS (SELECT 1 FROM own_offer_runs newer WHERE newer.source=r.source
          AND newer.status='completed' AND newer.finished_at>r.finished_at)
      ORDER BY c.last_detected_at DESC LIMIT 200`),
  ]);
  return { mode: 'observation_only', dailyCounts: daily.rows, runs: runs.rows, validatedCandidates: candidates.rows };
}

module.exports = { startRun, stagePage, finishRun, failRun, observationReport };
