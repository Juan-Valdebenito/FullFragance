const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const url = process.env.OWN_OFFERS_TEST_DATABASE_URL;
test('Postgres observation lifecycle, strict detector, retention and dedupe', { skip: !url }, async () => {
  assert.ok(['localhost','127.0.0.1','[::1]'].includes(new URL(url).hostname), 'Integration tests require a local disposable database');
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: url, max: 1 });
  const schema = `offers_test_${Date.now()}`;
  await pool.query(`CREATE SCHEMA ${schema}`);
  await pool.query(`SET search_path TO ${schema}`);
  const query = (sql, args) => pool.query(sql, args);
  const dbPath = require.resolve('../src/data/pgDatabase');
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: {
    query, transaction: async fn => {
      await query('BEGIN');
      try { const result = await fn(query); await query('COMMIT'); return result; }
      catch (error) { await query('ROLLBACK'); throw error; }
    },
  } };
  const service = require('../src/data/ownOffersDatabase');
  try {
    await query('CREATE TABLE scraped_products(source text,sku text)');
    const migration = fs.readFileSync(path.join(__dirname, '../scripts/migrations/002-own-offers.sql'), 'utf8');
    await query(migration);
    await query(migration);
    const product = (sku, price = 40000, list = 100000) => ({ source: 'silk-cl', sku, name: 'Dior Sauvage EDP 100 ml', price, currency: 'CLP', available: true, url: 'https://example.com', raw: { compareAtPrice: list } });
    const job = () => ({ id: randomUUID(), source: 'silk-cl', scanned: 12 });
    const first = job();
    await service.startRun(first);
    const { rows: [{ day }] } = await query('SELECT observed_on::text AS day FROM own_offer_runs WHERE id=$1', [first.id]);
    await query(`INSERT INTO own_price_daily SELECT 'silk-cl',sku,$1::date-n,price,100000,true,'internet'
      FROM (VALUES ('valid',100000),('inflated',60000),('extreme',100000),('boundary',100000)) x(sku,price), generate_series(1,7) n`, [day]);
    await query(`INSERT INTO own_price_daily VALUES ('abc-cl','old',$1::date-30,100000,100000,true,'internet'),
      ('silk-cl','keep',$1::date-29,100000,100000,true,'internet'),
      ('silk-cl','valid',$1::date-8,1,100000,false,'internet'),
      ('silk-cl','valid',$1::date,1,100000,true,'internet')`, [day]);
    await service.stagePage(first, [product('valid'), product('inflated'),product('new'),product('extreme',19000),product('boundary',50000),product('below',50001)]);
    await service.stagePage(first, [product('valid'), { ...product('body'), name: 'Body Mist 100 ml' }]);
    const counts = await service.finishRun(first);
    assert.deepEqual(counts, { announced: 5, validated: 3, new_candidates: 5 });
    const rows = (await query('SELECT * FROM own_offer_candidates ORDER BY sku')).rows;
    assert.equal(rows.find(r => r.sku === 'inflated').status, 'announced_unvalidated');
    assert.equal(rows.find(r => r.sku === 'new').status, 'announced_unvalidated');
    assert.equal(rows.find(r => r.sku === 'extreme').review_required, true);
    assert.equal(rows.find(r => r.sku === 'valid').prior_min, 100000);
    assert.equal((await query("SELECT count(*)::int AS n FROM own_price_daily WHERE sku='old'")).rows[0].n, 0);
    assert.equal((await query("SELECT count(*)::int AS n FROM own_price_daily WHERE sku='keep'")).rows[0].n, 1);
    const report = await service.observationReport();
    assert.equal(report.runs[0].unique_skus, 7);
    assert.equal(report.runs[0].eligible, 6);
    assert.equal(report.validatedCandidates.length, 3);
    const second = job();
    await service.startRun(second);
    await service.stagePage(second, [product('valid')]);
    assert.equal((await service.finishRun(second)).new_candidates, 0);
    assert.equal((await query("SELECT first_detected_at FROM own_offer_candidates WHERE sku='valid'")).rows[0].first_detected_at.toISOString(), rows.find(r => r.sku === 'valid').first_detected_at.toISOString());
    assert.equal((await service.observationReport()).validatedCandidates.length, 1);
    assert.equal((await service.observationReport()).dailyCounts[0].new_candidates, 5);
    const failed = job();
    await service.startRun(failed);
    await service.stagePage(failed, [product('valid', 1)]);
    await service.failRun(failed, new Error('partial scrape'));
    assert.equal((await query("SELECT price FROM own_perfume_inventory WHERE sku='valid'")).rows[0].price, 40000);
    assert.equal((await query('SELECT count(*)::int AS n FROM own_offer_stage')).rows[0].n, 0);
    assert.equal((await service.observationReport()).validatedCandidates.length, 1);
    const third = job();
    await query(`INSERT INTO own_price_daily SELECT 'silk-cl','six',$1::date-n,100000,100000,true,'internet' FROM generate_series(1,6) n`, [day]);
    await service.startRun(third);
    await service.stagePage(third, [product('six'),
      { ...product('unavailable'), available: false },
      { ...product('fallback'), raw: { compareAtPrice: 100000, referenceScope: 'product_fallback' } },
      { ...product('card'), source: 'falabella-cl', raw: { prices: [
        { type: 'normalPrice', crossed: true, price: ['100.000'] }, { type: 'cmrPrice', price: ['40.000'] },
      ] } },
    ]);
    assert.deepEqual(await service.finishRun(third), { announced: 2, validated: 0, new_candidates: 2 });
    assert.equal((await service.observationReport()).validatedCandidates.length, 0);
  } finally {
    await query(`DROP SCHEMA ${schema} CASCADE`);
    await pool.end();
  }
});
